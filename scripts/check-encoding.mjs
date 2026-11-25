const response = await fetch("http://localhost:3000/api/scan", {
  method: "POST",
  headers: {
    "Content-Type": "application/json; charset=utf-8"
  },
  body: JSON.stringify({
    text: "Bạn đã trúng thưởng 50 triệu đồng. Chuyển 500000 VND để nhận thưởng."
  })
});

console.log("HTTP:", response.status);

const raw = await response.arrayBuffer();

const decoded = new TextDecoder("utf-8", {
  fatal: true
}).decode(raw);

const data = JSON.parse(decoded);

console.log("AI Failed:", data.aiFailed);
console.log("Risk:", data.result.risk_level);
console.log("Headline:", data.result.headline);

console.log(
  "Codepoints:",
  [...data.result.headline]
    .map(c => c.codePointAt(0).toString(16))
    .join(" ")
);
