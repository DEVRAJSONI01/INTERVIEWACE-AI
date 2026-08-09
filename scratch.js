const { generateText } = require("ai");
const { createGoogleGenerativeAI } = require("@ai-sdk/google");

const google = createGoogleGenerativeAI({
  apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
});

async function main() {
  try {
    const { text } = await generateText({
      model: google("gemini-3.1-flash-lite"),
      prompt: "Hello",
    });
    console.log("Success gemini-3.1-flash-lite:", text);
  } catch (error) {
    console.error("Error:", error.message);
  }
}

main();
