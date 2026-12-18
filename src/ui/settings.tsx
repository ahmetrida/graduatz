import { useState, type ReactNode } from "react";
import { Button, Toggle } from "./actions";
import { mascotPortraits } from "./assets";
import { Dialog } from "./layers";
import "./settings.css";

export const accents = ["Green", "Pink", "Saffron", "Yellow", "Purple"] as const;
export type Accent = Lowercase<typeof accents[number]>;
export type Pet = keyof typeof mascotPortraits;

const pets = [
  ["soren", "Soren", "Wise, observant, quietly encouraging"],
  ["sabriel", "Sabriel", "Elegant, curious, neatly organized"],
  ["lucan", "Lucan", "Clever, adaptable, quietly resourceful."],
  ["elowen", "Elowen", "Gentle, thoughtful, naturally curious."],
  ["cassian", "Cassian", "Calm, playful, patiently supportive."],
] as const;

type SettingsProps = {
  open: boolean;
  accent: Accent;
  setAccent: (value: Accent) => void;
  pet: Pet;
  setPet: (value: Pet) => void;
  preferenceControls: ReactNode;
  onClearProgress: () => void;
  sound: boolean;
  setSound: (value: boolean) => void;
  remember: boolean;
  setRemember: (value: boolean) => void;
  progressReady?: boolean;
  notice?: ReactNode;
};

function SettingsGroup({ title, description, children }: {
  title: string; description: string; children: ReactNode;
}) {
  return (
    <section className="settings-group" aria-label={title}>
      <header><h3>{title}</h3><p>{description}</p></header>
      {children}
    </section>
  );
}

function Check() {
  return <span aria-hidden="true" className="site-icon site-icon--check" />;
}

function Notice({ children }: { children: ReactNode }) {
  return <p className="settings-notice"><span aria-hidden="true" className="settings-info" />{children}</p>;
}

export function SettingsContents({
  open, accent, setAccent, pet, setPet, preferenceControls, onClearProgress,
  sound, setSound, remember, setRemember, progressReady = true, notice,
}: SettingsProps) {
  const [confirmation, setConfirmation] = useState<"disable" | "clear" | null>(null);
  const [, name, description] = pets.find(([value]) => value === pet)!;
  const portrait = mascotPortraits[pet];
  const clearing = confirmation === "clear";

  if (!open) return null;
  return (
    <>
      <div className="site-settings__mobile-controls">{preferenceControls}</div>
      <div className="settings-groups">
        <SettingsGroup title="Accent Theme" description="Choose a colour that suits you.">
          <div className="settings-options" role="radiogroup" aria-label="Accent Theme">
            {accents.map(label => {
              const value = label.toLowerCase() as Accent;
              return (
                <label key={label} className="preview-choice">
                  <input type="radio" name="accent" checked={accent === value} onChange={() => setAccent(value)} />
                  <span className="preview-swatch" data-accent={value} data-appearance="light">
                    {accent === value && <Check />}
                  </span>
                  <span>{label}</span>
                </label>
              );
            })}
          </div>
        </SettingsGroup>
        <SettingsGroup title="Choose Your Pet" description="Pick your academic companion.">
          <div className="settings-pet">
            <span className="settings-pet__portrait"><img src={portrait.src} alt="" /></span>
            <div className="settings-pet__detail">
              <div className="settings-pet__name"><strong>{name}</strong><span><Check />Selected</span></div>
              <p>{description}</p>
            </div>
          </div>
          <div className="settings-options settings-options--pets" role="radiogroup" aria-label="Choose Your Pet">
            {pets.map(([value, label]) => (
              <label key={value} className="preview-choice">
                <input type="radio" name="pet" checked={pet === value} onChange={() => setPet(value)} />
                <span className="settings-pet-choice"><img src={mascotPortraits[value].src} alt="" />{label}</span>
              </label>
            ))}
          </div>
        </SettingsGroup>
        <SettingsGroup title="Mascot Sounds" description="Hear your companion's natural sounds.">
          <Toggle label="Enable Sound" checked={sound} onChange={setSound} icon={sound && <Check />} />
          <Notice>Your companion's sounds are optional and designed to be unobtrusive.</Notice>
        </SettingsGroup>
        <SettingsGroup title="Data and Privacy" description="Manage your academic progress on this device.">
          <Toggle label="Remember my progress" disabled={!progressReady} checked={remember}
            onChange={next => next ? setRemember(true) : setConfirmation("disable")} icon={remember && <Check />} />
          <Button variant="secondary" compact className="settings-clear" disabled={!progressReady}
            onClick={() => setConfirmation("clear")}>Clear Academic Progress</Button>
          <Notice>Turning off progress saving removes saved academic data from this browser without affecting your current session.</Notice>
        </SettingsGroup>
      </div>
      {notice}
      <Dialog open={confirmation !== null} onClose={() => setConfirmation(null)}
        icon={<span className={"settings-dialog-icon " + (clearing ? "settings-dialog-icon--clear" : "settings-dialog-icon--disable")} />}
        title={clearing ? "Clear Academic Progress?" : "Turn Off Remember My Progress?"}
        description={clearing ? "This will remove your locally saved academic progress from this browser. This action can't be undone."
          : "Graduatz will stop saving your academic progress on this device. Your current progress will be kept until you clear it."}
        actions={<>
          <Button variant="secondary" onClick={() => setConfirmation(null)}>Cancel</Button>
          <Button onClick={() => {
            setConfirmation(null);
            if (clearing) onClearProgress();
            else setRemember(false);
          }}>Continue</Button>
        </>} />
    </>
  );
}
