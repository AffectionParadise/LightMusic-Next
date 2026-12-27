// Primitive visual fields in Folia v0.8.6 appearanceCodec.ts. Local resources,
// extension parameters and service settings are deliberately excluded.
export const appearanceTunings: Record<string, string[]> = {
  miro: ['snowNight', 'transparent', 'swapTranslation', 'keywordColors', 'themeColorMix'],
  metaphor: ['cutPace', 'cameraMotion', 'flow', 'blobs', 'halftone', 'grain', 'negative', 'flip', 'keywordColors', 'transitions'],
  hanabi: ['colorMode', 'sparkAmount', 'ornamentAmount', 'textMotion', 'blockOpacity', 'riseSpeed', 'spin', 'ambient',
    'glow', 'bloom', 'chorusBloom', 'launches', 'overlayFrame', 'textOnly'],
  machi: ['scene', 'timeOfDay', 'weather', 'camera', 'motion', 'motionSpeed', 'aperture', 'dof', 'dofRange',
    'tiltShift', 'focus', 'focusOffset', 'simulatedBeat'],
  nebbia: ['behind', 'glass', 'rain', 'credits', 'directWrite', 'jitter', 'warp', 'mist', 'hold', 'refog', 'strokeWidth',
    'writeSpeed', 'doodle', 'busSpeed', 'neon', 'spot', 'spotX', 'rainHit', 'rainBig', 'bump', 'jellies', 'jellySize',
    'bubbles', 'dew', 'dewSize', 'dewGlint', 'snow', 'snowSize', 'snowMelt', 'snowGroundMelt', 'snowGroundLight']
}
const choices: Record<string, string[]> = {
  appear: ['write', 'fade', 'breath'],
  fade: ['fog', 'fingers'],
  layouts: ['ribbon', 'lines2', 'lines3', 'cross', 'pillar', 'header', 'badge'],
  scenery: ['spot', 'buildings', 'lights', 'cars', 'road']
}
export function nebbiaChoice(key: string, value: unknown) {
  return Object.hasOwn(choices, key) && Array.isArray(value) && value.length <= choices[key].length &&
    new Set(value).size === value.length && value.every(item => choices[key].includes(item))
}
export const tuningCodes: Record<string, { mode: string; fields: Record<string, string> }> = {
  ct: { mode: 'classic', fields: {
    ewr: 'enableWordRotation',
    bfm: 'breathingFloatMultiplier',
    ull: 'useLegacyLayout',
    cws: 'wordSpacing',
    hw: 'handwriting'
  } },
  cat: { mode: 'cadenza', fields: {
    cfs: 'fontScale',
    wr: 'widthRatio',
    ma: 'motionAmount',
    gi: 'glowIntensity',
    bi: 'beamIntensity',
    hw: 'handwriting'
  } },
  pt: { mode: 'partita', fields: {
    sgl: 'showGuideLines',
    usl: 'useSemanticLayout',
    smi: 'staggerMin',
    sma: 'staggerMax',
    hw: 'handwriting'
  } },
  ft: { mode: 'fume', fields: {
    hps: 'hidePrintSymbols',
    dgb: 'disableGeometricBackground',
    boo: 'backgroundObjectOpacity',
    thr: 'textHoldRatio',
    ctm: 'cameraTrackingMode',
    csp: 'cameraSpeed',
    gi: 'glowIntensity',
    hs: 'heroScale',
    hw: 'handwriting'
  } },
  clt: { mode: 'claddagh', fields: {
    fsr: 'focusScaleRatio',
    rs: 'radiusScale',
    etd: 'ellipseTiltDeg',
    cpx: 'positionX',
    cpy: 'positionY',
    cst: 'showTranslation',
    cts: 'translationScale',
    ctl: 'translationLetterSpacingOffset'
  } },
  cpt: { mode: 'cappella', fields: {
    sem: 'showEmoMessages'
  } },
  tt: { mode: 'tilt', fields: {
    sp: 'splitProbability',
    tsp: 'tiltStyleProbability',
    tcs: 'colorScheme'
  } },
  dot: { mode: 'diorama', fields: {
    cs: 'cameraSpeed',
    ma: 'motionAmount',
    ar: 'audioReactivity',
    pd: 'particleDensity',
    psz: 'particleScale',
    pge: 'particleGlowEnabled',
    pgi: 'particleGlowIntensity',
    spa: 'showParticles',
    bpc: 'backgroundParticleCircumference',
    bpr: 'backgroundParticleRadial',
    ge: 'glowEnabled',
    gi: 'glowIntensity',
    se: 'soulEnabled',
    si: 'soulIntensity',
    sae: 'soulActiveEnabled',
    gre: 'gradientEnabled',
    gri: 'gradientIntensity',
    kce: 'keywordColoringEnabled'
  } },
  mt: { mode: 'monet', fields: {
    kce: 'keywordColoringEnabled',
    msd: 'showDescription',
    mav: 'showAudioVisualization',
    mas: 'audioStyle',
    mfs: 'fontScale',
    mps: 'portraitSource',
    pox: 'portraitOffsetX',
    mpy: 'portraitStyle',
    mpdh: 'showPortraitDragHanger',
    mmir: 'mirrorLayout',
    mdv: 'descriptionVisibility',
    mhv: 'portraitHangerVisibility'
  } },
  pdt: { mode: 'pendolo', fields: {
    sgd: 'showGearDecor',
    scg: 'showCenterGradient',
    sco: 'showCoverOnWatchFace',
    elg: 'enableLineGlow'
  } },
  snt: { mode: 'sonnet', fields: {
    ci: 'cameraIntensity',
    tm: 'typographyMotion',
    md: 'mgDensity',
    sot: 'showOnlyText',
    sg: 'showGuide',
    sbm: 'showBackgroundMg',
    sfg: 'showFixedGeo',
    sgdt: 'showGiantDecorativeText',
    sbd: 'showBackgroundDecor',
    et: 'enableTransitions',
    ofm: 'outerFrameMode',
    tr: 'textureResolution',
    ppe: 'postProcessEnabled',
    ppg: 'postProcessGrain',
    ppc: 'postProcessContrast',
    ppr: 'postProcessRgbShift',
    pph: 'postProcessHalftone',
    ppv: 'postProcessVignette',
    ppld: 'postProcessLensDistortion',
    pplx: 'postProcessLensDispersion'
  } },
  tmp: { mode: 'tempera', fields: {
    ci: 'cameraIntensity',
    gm: 'glyphMotion',
    wll: 'wholeLineLyrics',
    gss: 'glyphSettleStretch',
    dof: 'depthOfField',
    dpn: 'depthPan',
    gd: 'glyphDepth',
    cm: 'colorMode',
    sb: 'showBlocks',
    sd: 'showDecor',
    scm: 'showCornerMarks',
    ti: 'textInversion',
    lid: 'layerImageDepth',
    lif: 'layerImageFrequency',
    et: 'enableTransitions',
    tr: 'textureResolution',
    ppe: 'postProcessEnabled',
    pptc: 'postProcessTextureCompression',
    ppg: 'postProcessGrain',
    ppc: 'postProcessContrast',
    ppr: 'postProcessRgbShift',
    ppv: 'postProcessVignette',
    ppld: 'postProcessLensDistortion'
  } },
  lmt: { mode: 'lumiere', fields: {
    li: 'lightIntensity',
    ar: 'audioResponse',
    fd: 'fogDensity',
    df: 'darkField',
    ma: 'moteAmount',
    bl: 'bloom',
    tb: 'textBloom',
    uo: 'unlitOpacity',
    wn: 'windowNeighbors',
    dc: 'decay',
    ec: 'echo',
    fo: 'fogOctaves',
    la: 'lineArt',
    fb: 'frontBokeh',
    tr: 'trails',
    ht: 'hideTrails',
    st: 'seamlessTransitions',
    of: 'overlayFrame',
    txo: 'textOnly',
    kc: 'keywordColors',
    thi: 'themeIcons',
    tcm: 'themeColorMix',
    rq: 'renderQuality'
  } },
  mbt: { mode: 'monetBackground', fields: {
    mbs: 'backgroundSource',
    mbl: 'backgroundLayout',
    mbb: 'backgroundBlurPx',
    mbo: 'backgroundOverlayOpacity',
    mbg: 'backgroundGrayscale',
    mbsat: 'backgroundSaturation',
    mbw: 'backgroundWash',
    mbh: 'backgroundHalfPaneOffsetX',
    mbwcm: 'backgroundWashColorMode',
    mbwcc: 'backgroundWashCustomColor',
    mbde: 'backgroundDriftEnabled',
    mbds: 'backgroundDriftStrength',
    mbse: 'backgroundStreaksEnabled'
  } },
  nbt: { mode: 'nomandBackground', fields: {
    is: 'imageSource',
    dt: 'ditheringType',
    s: 'size',
    cs: 'colorSteps',
    oc: 'originalColors',
    i: 'inverted',
    oe: 'overlayEnabled',
    oo: 'overlayOpacity'
  } },
  lbt: { mode: 'latentBackground', fields: {
    dm: 'displayMode',
    cs: 'colorSource',
    dopv: 'dynamicOnlyInPlayer',
    ebr: 'enhancedBeatResponse',
    ds: 'ditheringSpeed',
    das: 'ditheringAudioSpeed',
    dz: 'ditheringSize',
    dop: 'ditheringOpacity',
    ms: 'meshSpeed',
    mas: 'meshAudioSpeed',
    md: 'meshDistortion',
    mw: 'meshSwirl',
    oe: 'overlayEnabled',
    oo: 'overlayOpacity'
  } },
  sbt: { mode: 'soraBackground', fields: {
    bl: 'blank'
  } }
}
