import { readFile } from "node:fs/promises";

const image = await readFile("./tests/fixtures/ocr-sample.png");

const body = JSON.stringify({
  imageBase64: image.toString("base64"),
});

const controller = new AbortController();
const timeout = setTimeout(() => controller.abort(), 180_000);
const started = performance.now();

try {
  console.log("BILL_API_STARTED");

  const response = await fetch("http://localhost:3000/api/bill", {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=utf-8",
    },
    body,
    signal: controller.signal,
  });

  const raw = await response.text();
  const elapsed = ((performance.now() - started) / 1000).toFixed(2);

  console.log("HTTP:", response.status);
  console.log("Elapsed:", elapsed, "seconds");

  const data = JSON.parse(raw);

  console.log("AI Failed:", data.aiFailed);
  console.log("Risk:", data.result?.risk_level);
  console.log("Scam Type:", data.result?.scam_type);
  console.log("Headline:", data.result?.headline);
  console.log("Limitations:", data.result?.limitations);
} catch (error) {
  console.error("BILL_API_FAILED:", error.name, error.message);
  console.log(
    "Elapsed:",
    ((performance.now() - started) / 1000).toFixed(2),
    "seconds"
  );
} finally {
  clearTimeout(timeout);
}
