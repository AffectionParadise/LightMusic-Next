// 在原生 Intel 执行机验证桌面 OpenGL 的核心上下文、实际加速标记与离屏读回。
// 与 Electron 的 WebGL2 分开记录，只输出能力和固定测试值的判断结果。
#define GL_SILENCE_DEPRECATION
#include <OpenGL/OpenGL.h>
#include <OpenGL/gl3.h>
#include <stdio.h>

static void probe(int accelerated) {
    CGLPixelFormatAttribute attrs[] = {
        kCGLPFAOpenGLProfile, (CGLPixelFormatAttribute)kCGLOGLPVersion_3_2_Core,
        kCGLPFAAllowOfflineRenderers, kCGLPFAAccelerated, kCGLPFANoRecovery, 0
    };
    if (!accelerated) attrs[3] = 0;
    CGLPixelFormatObj format = NULL;
    CGLContextObj context = NULL;
    GLint count = 0, actual = 0, major = 0, minor = 0, screen = 0;
    GLubyte data[4] = {0};
    CGLError result = CGLChoosePixelFormat(attrs, &format, &count);
    if (!result && format && count > 0) {
        result = CGLCreateContext(format, NULL, &context);
        if (!result && context) result = CGLSetCurrentContext(context);
        if (!result && context) {
            CGLGetVirtualScreen(context, &screen);
            CGLDescribePixelFormat(format, screen, kCGLPFAAccelerated, &actual);
            glGetIntegerv(GL_MAJOR_VERSION, &major);
            glGetIntegerv(GL_MINOR_VERSION, &minor);
            GLuint fb, color;
            glGenFramebuffers(1, &fb);
            glBindFramebuffer(GL_FRAMEBUFFER, fb);
            glGenRenderbuffers(1, &color);
            glBindRenderbuffer(GL_RENDERBUFFER, color);
            glRenderbufferStorage(GL_RENDERBUFFER, GL_RGBA8, 1, 1);
            glFramebufferRenderbuffer(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_RENDERBUFFER, color);
            if (glCheckFramebufferStatus(GL_FRAMEBUFFER) == GL_FRAMEBUFFER_COMPLETE) {
                glClearColor(1, 0, 1, 1);
                glClear(GL_COLOR_BUFFER_BIT);
                glReadPixels(0, 0, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, data);
            }
            glDeleteRenderbuffers(1, &color);
            glDeleteFramebuffers(1, &fb);
            CGLSetCurrentContext(NULL);
        }
    }
    if (context) CGLReleaseContext(context);
    if (format) CGLReleasePixelFormat(format);
    printf("::notice title=OpenGL core::strict=%d formats=%d error=%d accelerated=%d version=%d.%d pixels=%d\n",
           accelerated, count, result, actual, major, minor,
           data[0] == 255 && data[1] == 0 && data[2] == 255 && data[3] == 255);
}

int main(void) {
    probe(1);
    probe(0);
    return 0;
}
