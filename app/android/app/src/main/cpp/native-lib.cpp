#include <jni.h>
#include <mutex>
#include <string>
#include "cli/Protocol.hpp"

namespace {
std::mutex g_mutex;
hnefatafl::Protocol g_protocol;
} // namespace

extern "C" JNIEXPORT jstring JNICALL
Java_org_valhallaserver_hnefatafl_HnefataflEnginePlugin_nativeExecute(
    JNIEnv* env,
    jobject /* thiz */,
    jstring command) {
    if (!command) {
        return env->NewStringUTF("");
    }
    const char* chars = env->GetStringUTFChars(command, nullptr);
    std::string line(chars ? chars : "");
    env->ReleaseStringUTFChars(command, chars);

    std::string output;
    {
        std::lock_guard<std::mutex> lock(g_mutex);
        output = g_protocol.execute(line);
    }
    return env->NewStringUTF(output.c_str());
}
