"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

const choices = [
  { value: "light", label: "白天", Icon: Sun },
  { value: "dark", label: "夜晚", Icon: Moon },
  { value: "system", label: "跟随系统", Icon: Monitor },
] as const;

export function AppearanceSettings() {
  const { theme, setTheme } = useTheme();

  return (
    <div className="settings-content">
      <fieldset>
        <legend className="appearance-legend">外观主题</legend>
        <div className="appearance-options">
          {choices.map(({ value, label, Icon }) => (
            <label key={value} className="appearance-option">
              <input
                type="radio"
                className="visually-hidden"
                name="shike-appearance"
                value={value}
                checked={(theme ?? "system") === value}
                onChange={() => setTheme(value)}
              />
              <span className="appearance-label">
                <Icon size={20} aria-hidden="true"/>
                {label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
