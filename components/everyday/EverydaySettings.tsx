import { interfaceChoice, useEveryday } from "@/hooks/useEveryday";
import { useI18n } from "@/hooks/useI18n";

export function EverydaySettings() {
  const { t } = useI18n();
  const everyday = useEveryday();
  return (
    <section className="settings-general-section">
      <h3 className="settings-general-heading">{t("everyday.interface")}</h3>
      <div className="settings-send-mode-options" role="radiogroup" aria-label={t("everyday.interface")}>
        {(["default", "everyday"] as const).map((choice) => (
          <label className="settings-send-mode-option" key={choice}>
            <input type="radio" className="sr-only" name="interface" value={choice}
              checked={everyday === (choice === "everyday")} onChange={() => interfaceChoice.set(choice)} />
            <span className="settings-send-mode-label">{choice === "everyday" ? t("everyday.name") : t("i18n.default")}</span>
          </label>
        ))}
      </div>
    </section>
  );
}
