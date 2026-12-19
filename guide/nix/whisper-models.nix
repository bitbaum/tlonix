# The speech models Virgil listens with, downloaded once from whisper.cpp's
# page on huggingface.co. English only is smaller and a little better at
# English; the multilingual one hears German, French, Italian and the rest.
{ fetchurl }:
{
  en = fetchurl {
    url = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin";
    hash = "sha256-oDd5yG3zMjB19eeWyyzlAp8A7Ihp7uP9+4l6/jbG0AI=";
  };
  multilingual = fetchurl {
    url = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin";
    hash = "sha256-YO1bw90U7qhWST0zQ0m0BXgt3K8AKNS130CINF+6Lv4=";
  };
}
