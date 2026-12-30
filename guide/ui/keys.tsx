// The keys, as they are on this computer now.
import { Fragment, useEffect, useState } from "react";
import { api } from "./api";

type Group = { name: string; keys: { does: string; key: string }[] };
const NAMES: Record<string, string> = { Left: "←", Right: "→", Up: "↑", Down: "↓", PgUp: "Page Up", PgDown: "Page Down", Return: "Enter", Meta: "Meta" };

export function Keys({ onTrouble }: { onTrouble: (text: string) => void }) {
  const [groups, setGroups] = useState<Group[]>([]);
  useEffect(() => {
    api<{ groups: Group[] }>("/api/keys")
      .then((r) => setGroups(r.groups))
      .catch((e) => onTrouble(e.message));
  }, [onTrouble]);
  return (
    <section className="g-keylist" aria-label="Keys">
      {groups.map((g) => (
        <div className="g-group" key={g.name}>
          <h2>{g.name}</h2>
          <dl>
            {g.keys.map((k) => (
              <div key={k.does}>
                <dt>{k.does}</dt>
                <dd>
                  {k.key.split("+").map((p, i) => (
                    <Fragment key={i}>
                      <kbd>{NAMES[p] ?? p}</kbd>
                    </Fragment>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
      <p className="g-quiet">Meta is the key with the Windows or the Command sign. Change any of them in System Settings, Shortcuts.</p>
    </section>
  );
}
