import { useEffect, useState } from "react";

const choices = {
  theme: ["System", "Light", "Dark"],
  density: ["Comfortable", "Compact"],
  text: ["Standard", "Large"],
};

export function useAppearance() {
  const [prefs, setPrefs] = useState(() => Object.fromEntries(
    Object.entries(choices).map(([key, options]) => {
      const stored = localStorage.getItem("virgil-" + key);
      return [key, stored && options.includes(stored) ? stored : options[0]];
    }),
  ));
  useEffect(() => {
    const day = matchMedia("(prefers-color-scheme: light)");
    const root = document.documentElement;
    const apply = () => {
      const light = prefs.theme === "System" ? day.matches : prefs.theme === "Light";
      root.dataset.theme = light ? "light" : "dark";
      root.style.colorScheme = root.dataset.theme;
      root.dataset.density = prefs.density.toLowerCase();
      root.dataset.text = prefs.text.toLowerCase();
    };
    apply();
    day.addEventListener("change", apply);
    return () => day.removeEventListener("change", apply);
  }, [prefs]);
  return <section className="g-appearance" aria-label="Virgil appearance">
    <h3>Virgil appearance</h3>
    {Object.entries(choices).map(([key, options]) => <label key={key}>
      {{theme:"Theme", density:"Chat spacing", text:"Text size"}[key]}
      <select value={prefs[key]} onChange={(e) => {
        const value = e.target.value;
        localStorage.setItem("virgil-" + key, value);
        setPrefs((p) => ({ ...p, [key]: value }));
      }}>{options.map((o) => <option key={o}>{o}</option>)}</select>
    </label>)}
  </section>;
}
