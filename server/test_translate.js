const text = "hello";
const targetLang = "es";

async function run() {
  try {
    const response = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=${encodeURIComponent(text)}`);
    if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
    }
    const data = await response.json();
    const translatedText = data[0].map((item) => item[0]).join("");
    console.log("Translated:", translatedText);
  } catch (error) {
    console.error("Error:", error);
  }
}

run();
