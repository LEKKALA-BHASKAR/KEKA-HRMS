import Link from "next/link";
import type { ActionCard } from "@/lib/action-cards";
import s from "./action-cards.module.css";

/** "Needs your attention": the viewer's own fix-it cards, most urgent first. */
export function ActionCards({ cards }: { cards: ActionCard[] }) {
  if (!cards.length) return null;
  return (
    <section className={s.box} aria-label="Needs your attention">
      <h2 className={s.head}>Needs your attention <span className={s.count}>{cards.length}</span></h2>
      <ul className={s.list}>
        {cards.map((c) => (
          <li key={c.key} className={s.card} data-tone={c.tone}>
            <div className={s.text}><strong>{c.title}</strong><span>{c.detail}</span></div>
            <Link href={c.href} className={s.cta}>{c.cta}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
