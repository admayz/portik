// The notch pages on the front page: a click shows that page's picture.
const picks = [...document.querySelectorAll("[data-page]")];
const shots = [...document.querySelectorAll("[data-shot]")];
for (const pick of picks) {
  pick.addEventListener("click", () => {
    for (const p of picks) p.setAttribute("aria-pressed", String(p === pick));
    for (const s of shots) s.hidden = s.dataset.shot !== pick.dataset.page;
  });
}

// The search box on the feature list: keeps the items that hold every word.
const find = document.getElementById("find");
if (find) {
  const fold = (s) => s.toLocaleLowerCase("tr-TR").replace(/ı/g, "i").replace(/i̇/g, "i");
  const topics = [...document.querySelectorAll(".topics section")].map((el) => ({
    el,
    name: fold(el.querySelector("h2").textContent),
    items: [...el.querySelectorAll("dl > div")].map((item) => ({ item, text: fold(item.textContent) })),
  }));
  find.addEventListener("input", () => {
    const words = fold(find.value).split(/\s+/).filter(Boolean);
    let any = false;
    for (const { el, name, items } of topics) {
      let left = 0;
      for (const { item, text } of items) {
        item.hidden = !words.every((w) => `${name} ${text}`.includes(w));
        if (!item.hidden) left++;
      }
      el.hidden = !left;
      any ||= left > 0;
    }
    document.querySelector(".none").hidden = any;
  });
}
