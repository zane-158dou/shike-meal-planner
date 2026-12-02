/** Original cookbook illustration for recipes with no verified photo. */
const paperByTone: Record<string, string> = {
  green: "#dce5d2", tomato: "#f1dfd3", pepper: "#e4e3c9", mushroom: "#e9ded0",
  shrimp: "#f0dfd1", pumpkin: "#f1e1bf", corn: "#eae4c8", berry: "#eee0df",
};

export function FoodArt({ tone = "green" }: { tone?: string }) {
  return <svg viewBox="0 0 324 144" aria-hidden="true" className="food-art" style={{background:paperByTone[tone] || paperByTone.green}}>
    <path d="M0 106Q80 84 160 107T324 109V144H0Z" fill="#234638" opacity=".065"/>
    <g fill="none" stroke="#234638" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
      <path d="M84 54q32-11 76 4 39-18 76-6l-9 59q-35-9-68 4-41-14-73-4Z" fill="#fffdf8"/>
      <path d="M160 58v56m-77-54q-4 0-7 3l1 54q41-6 82 3 33-10 76-4l7-55-7-4" />
      <path d="M95 66q22-4 49 5m-48 7q18-3 45 5m-44 8q17-2 33 3m42-23q24-10 44-8m-44 20q23-8 36-8" opacity=".55"/>
      <path d="M52 116q19-10 25-34m-18 28-12-4q-9-5-10-12 12 0 17 10m9-1q18-2 20-15-12 5-18 11m6-10q-16-7-14-19 11 5 14 19"/>
      <path d="M261 114l19-83m-11 85 19-84" stroke="#93432b" strokeWidth="2"/>
    </g>
  </svg>;
}
