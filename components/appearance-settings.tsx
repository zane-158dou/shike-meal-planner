"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useI18n } from "@/components/i18n-provider";
import { appearanceMessages } from "@/locales/appearance-messages";

const choices = [
  { value: "light", Icon: Sun },
  { value: "dark", Icon: Moon },
  { value: "system", Icon: Monitor },
] as const;

export function AppearanceSettings() {
  const { theme, setTheme } = useTheme();
  const { locale } = useI18n();
  const copy = appearanceMessages[locale];

  return (
    <div className="settings-content">
      <fieldset>
        <legend className="appearance-legend">{copy.legend}</legend>
        <div className="appearance-options">
          {choices.map(({ value, Icon }) => (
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
                {copy[value]}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
