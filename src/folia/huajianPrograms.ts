// A program belongs to one renderer context. PIXI takes ownership of both
// shaders and the program only when it actually asks for that program.
type GL = WebGL2RenderingContext
type Program = { _key: number | string }
type Linked = { e: WebGLShader; s: WebGLShader; i: WebGLProgram }
type Batch = { programs: Map<Program['_key'], Linked>; fence?: WebGLSync | null }
const pending = new WeakMap<GL, Batch>()
const attributes = new WeakMap<WebGLProgram, string[]>()

// Only take the ES 1.00 shortcut on unversioned sources. A directive in
// either stage (even a possible one inside a comment) keeps full reflection.
const version = /#\s*version\b/
export function usesBlocks({ vertex, fragment }: { vertex: string; fragment: string }) {
  return version.test(vertex) || version.test(fragment)
}

// PIXI sorts active attributes and links again to assign stable locations.
// The shipped WebGL 1 shaders use both "attribute" and a macro named "in".
// Assign only simple inputs. Keep the original reflection and re-link path
// when a declaration is optimized out, unknown or has an explicit layout.
export function bindInputs(gl: GL, program: WebGLProgram, vertex: string) {
  if (version.test(vertex)) return
  const input = /^\s*(?:attribute|in)\s+(?:(?:lowp|mediump|highp)\s+)?(?:float|vec[234])\s+(\w+)\s*;/gm
  const names = Array.from(vertex.matchAll(input), match => match[1]).sort()
  if (!names.length || names.length > 8 || new Set(names).size !== names.length) return
  names.forEach((name, index) => gl.bindAttribLocation(program, index, name))
  attributes.set(program, names)
}

export function matchesInputs(program: WebGLProgram, active: string[]) {
  const names = attributes.get(program)
  attributes.delete(program)
  return !!names && names.length === active.length && active.every(name => names.includes(name))
}

export function primePrograms(
  gl: GL | undefined,
  candidates: () => (Program | undefined)[],
  link: (gl: GL, program: Program) => Linked
) {
  if (!gl || gl.isContextLost()) return
  const ext = gl.getExtension('KHR_parallel_shader_compile')
  if (!ext) return
  discard(gl)
  const batch: Batch = { programs: new Map() }
  pending.set(gl, batch)
  try {
    for (const program of candidates()) {
      if (program && !batch.programs.has(program._key))
        batch.programs.set(program._key, link(gl, program))
    }
    // ANGLE can return a cached LINK_STATUS while attribute reflection
    // still needs the GPU process. Poll the command fence without waiting.
    batch.fence = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    gl.flush()
  } catch (error) {
    discard(gl)
    throw error
  }
  return (expired: boolean) => {
    if (gl.isContextLost() || pending.get(gl) !== batch) return true
    if (batch.fence) {
      if (!expired && gl.clientWaitSync(batch.fence, 0, 0) === gl.TIMEOUT_EXPIRED) return false
      gl.deleteSync(batch.fence)
      batch.fence = null
    }
    if (expired) return true
    for (const { i } of batch.programs.values())
      if (!gl.getProgramParameter(i, ext.COMPLETION_STATUS_KHR)) return false
    return true
  }
}

export function claim(gl: GL, program: Program) {
  const programs = pending.get(gl)?.programs
  const result = programs?.get(program._key)
  programs?.delete(program._key)
  return result
}

export function discard(gl?: GL) {
  if (!gl) return
  const batch = pending.get(gl)
  if (!batch) return
  pending.delete(gl)
  if (gl.isContextLost()) return
  if (batch.fence) gl.deleteSync(batch.fence)
  for (const { e, s, i } of batch.programs.values()) {
    gl.deleteShader(e)
    gl.deleteShader(s)
    gl.deleteProgram(i)
  }
}
