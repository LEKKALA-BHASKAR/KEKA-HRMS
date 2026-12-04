"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { NavSection, NavTab, NavZone } from "@/lib/nav";
import { signOut, signOutEverywhere } from "@/app/actions/auth";
import { SearchPalette, type QuickAction } from "./search-palette";
import { Avatar } from "./avatar";
import { Assistant } from "./assistant";
import { Toaster } from "./toast";
import { Pwa } from "./pwa";
import { OfflineOwner } from "@/app/(app)/_time/offline-punches";
import { forgetDevice } from "@/lib/push-client";
import { ThemePanel } from "./theme-picker";
import { isDarkTheme } from "@keka/services/src/theme-math";
import {
  IconHome, IconUser, IconInbox, IconTeam, IconDollarCircle, IconOrg, IconEngage, IconUsers, IconUserPlus,
  IconTarget, IconTimer, IconWallet, IconLedger, IconSettings, IconBell, IconMenu, IconAlarm, IconGraduationCap, IconChart,
  IconChevronDown, IconPlus, IconShield, IconClock,
} from "./icons";

const ICONS: Record<string, (p: { className?: string; width?: number; height?: number }) => ReactNode> = {
  home: IconHome, user: IconUser, inbox: IconInbox, team: IconTeam, finance: IconDollarCircle, org: IconOrg,
  engage: IconEngage, people: IconUsers, hire: IconUserPlus, performance: IconTarget, projects: IconTimer,
  payroll: IconWallet, ledger: IconLedger, settings: IconSettings, time: IconAlarm, learn: IconGraduationCap, analytics: IconChart,
  visitors: IconShield, staffing: IconUserPlus,
};
/** Rail labels. */
const SHORT: Record<string, string> = {
  home: "Home", me: "Me", inbox: "Inbox", team: "My Team", finances: "My Finances", org: "Org", engage: "Engage", learn: "Learn",
  hire: "Hire", performance: "Performance", projects: "Projects", time: "Time", payroll: "Payroll", visitors: "Visitors", staffing: "Staffing",
};

const pathOf = (href: string) => href.split("?")[0];

/** How well a tab's path claims the URL: the longest matching prefix wins. */
function claim(pathname: string, p: string): number {
  if (p === "/") return pathname === "/" ? 1 : -1;
  return pathname === p || pathname.startsWith(`${p}/`) ? p.length : -1;
}

/**
 * A tab whose link carries a query (`/projects?tab=time`) wins over its
 * siblings on the same path when the URL has that query; one whose query
 * doesn't match still claims the path, just less strongly.
 */
function queryFit(href: string, search: URLSearchParams | null): number {
  const q = href.split("?")[1];
  if (!q) return 0;
  const want = new URLSearchParams(q);
  for (const [k, v] of want) if (search?.get(k) !== v) return -0.25;
  return 0.5;
}

export function activeLocation(sections: NavSection[], pathname: string, search: URLSearchParams | null = null) {
  let best = { score: -1, section: -1, tab: -1 };
  sections.forEach((s, si) => s.tabs.forEach((t, ti) => {
    for (const p of t.paths ?? [pathOf(t.href)]) {
      const base = claim(pathname, p);
      if (base < 0) continue;
      const score = base + (p === pathOf(t.href) ? queryFit(t.href, search) : 0);
      if (score > best.score) best = { score, section: si, tab: ti };
    }
  }));
  return best.score < 0 ? null : { section: sections[best.section], tab: sections[best.section].tabs[best.tab] };
}

export interface ShellUser { id: string; name: string; email: string; roles: string[]; title: string | null; employeeId: string | null; photoUrl: string | null }
export interface CreateAction { label: string; href: string; hint: string }

/** Badge counts, fetched after the page is on screen: by section key, and by tab href. */
export interface NavBadgeCounts { sections: Record<string, number>; tabs: Record<string, number>; notifications: number }

/**
 * The BOSS HR frame, laid out like Keka: a blue top bar across the page
 * (logo block, company, search, Ask BOSS, New, notifications, account),
 * a navy rail of modules down the left, and the open module's pages as an
 * UPPERCASE tab row (the rest under a grouped "More" when they don't fit).
 * On a phone the rail becomes a drawer and a bottom bar holds Home, Inbox,
 * clock-in and Me. Clicks highlight at once and pages are fetched on hover;
 * badge counts arrive after the page, never holding it up.
 */
export function AppShell({ sections, user, company, actions, creates, settingsHref, askSuggestions, theme, pushKey, children }: {
  sections: NavSection[]; user: ShellUser; company: string; actions: QuickAction[];
  creates: CreateAction[];
  settingsHref: string | null;
  askSuggestions: string[];
  /** The viewer's saved theme value (null = the default). */
  theme: string | null;
  /** The key browsers subscribe to push notifications with; null when the server has none. */
  pushKey: string | null;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const search = useSearchParams();
  const router = useRouter();
  const [drawer, setDrawer] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [counts, setCounts] = useState<NavBadgeCounts | null>(null);

  // A clicked link lights up at once; the real location takes over when the page arrives.
  const location = activeLocation(sections, pathname, search);
  const pendingLocation = pending ? activeLocation(sections, pathOf(pending), new URLSearchParams(pending.split("?")[1] ?? "")) : null;
  const here = pendingLocation ?? location;
  useEffect(() => { setPending(null); setDrawer(false); }, [pathname, search]);

  // Badge counts after paint, then every minute and when the window regains focus.
  useEffect(() => {
    let live = true;
    const load = () => fetch("/api/me/nav-counts", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((c: NavBadgeCounts | null) => { if (live && c) setCounts(c); })
      .catch(() => {});
    load();
    const t = window.setInterval(load, 60_000);
    window.addEventListener("focus", load);
    return () => { live = false; window.clearInterval(t); window.removeEventListener("focus", load); };
  }, [pathname]);

  // Keep the open module in view on a long rail.
  const rail = useRef<HTMLElement>(null);
  const activeKey = here?.section.key;
  useEffect(() => { rail.current?.querySelector(".r-item.active")?.scrollIntoView({ block: "nearest" }); }, [activeKey]);

  const go = (href: string) => setPending(href);
  const warm = (href: string) => { try { router.prefetch(href); } catch { /* best effort */ } };

  const zones = useMemo(() => {
    const order: NavZone[] = ["you", "company", "work"];
    return order.map((z) => sections.filter((s) => (s.zone ?? "you") === z)).filter((l) => l.length);
  }, [sections]);

  const tabCount = (t: NavTab) => counts?.tabs[t.href] ?? 0;

  return (
    <div className={`r-shell${drawer ? " drawer-open" : ""}`} data-mode={isDarkTheme(theme) ? "dark" : "light"}>
      <a href="#main" className="b-skip">Skip to content</a>

      <header className="r-top">
        <Link href="/" className="r-brand" aria-label="BOSS HR home" onClick={() => go("/")}>
          <span className="r-wordmark">BOSS<small>HR</small></span>
        </Link>
        <button type="button" className="b-icon-btn r-menu" aria-label="Open navigation" aria-expanded={drawer} onClick={() => setDrawer(true)}><IconMenu /></button>
        <span className="r-company" title={company}>{company}</span>
        <SearchPalette actions={actions} pages={pagesOf(sections)} />
        <div className="b-top-spacer" />
        <Assistant suggestions={askSuggestions} />
        {creates.length ? <CreateMenu creates={creates} /> : null}
        <Link href="/inbox/notifications" className="b-icon-btn" aria-label={`Notifications${counts?.notifications ? `, ${counts.notifications} unread` : ""}`} title="Notifications">
          <IconBell width={21} height={21} />
          {counts?.notifications ? <span className="b-badge-dot">{counts.notifications > 99 ? "99+" : counts.notifications}</span> : null}
        </Link>
        <AvatarMenu user={user} theme={theme} />
      </header>

      <MobileDrawer open={drawer} sections={sections} here={here} company={company} onClose={() => setDrawer(false)} onGo={go} counts={counts} />

      <div className="r-body">
        <aside className="r-rail" aria-label="Modules">
          <nav className="r-items" ref={rail}>
            {zones.map((list, zi) => (
              <div key={zi} className="r-zone">
                {list.map((s) => {
                  const Icon = ICONS[s.icon] ?? IconHome;
                  const active = here?.section.key === s.key;
                  const n = counts?.sections[s.key] ?? 0;
                  return (
                    <Link key={s.key} href={s.href} className={`r-item${active ? " active" : ""}`} aria-current={active ? "page" : undefined}
                      title={s.label} onClick={() => go(s.href)} onMouseEnter={() => warm(s.href)} onFocus={() => warm(s.href)}>
                      <span className="r-icon"><Icon width={20} height={20} />{n ? <span className="r-badge">{n > 99 ? "99+" : n}</span> : null}</span>
                      <span className="r-label">{SHORT[s.key] ?? s.label}</span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
          {settingsHref ? (
            <Link href={settingsHref} className={`r-item r-foot${pathname.startsWith("/admin/settings") ? " active" : ""}`} title="Settings" onClick={() => go(settingsHref)}>
              <span className="r-icon"><IconSettings width={20} height={20} /></span>
              <span className="r-label">Settings</span>
            </Link>
          ) : null}
        </aside>

        <div className="r-main">
          {here && here.section.tabs.length > 1 ? (
            <TabBar key={here.section.key} section={here.section} active={here.tab} onGo={go} warm={warm} count={tabCount} />
          ) : null}
          <main id="main" className="content" tabIndex={-1} aria-busy={!!pending}>
            <OfflineOwner.Provider value={user.id}>{children}</OfflineOwner.Provider>
          </main>
        </div>
      </div>

      <nav className="b-mobilebar" aria-label="Quick">
        <MobileLink href="/" label="Home" active={pathname === "/"} icon={<IconHome width={22} height={22} />} />
        <MobileLink href="/inbox" label="Inbox" active={pathname.startsWith("/inbox")} icon={<IconInbox width={22} height={22} />} count={counts?.sections.inbox} />
        {user.employeeId ? (
          <Link href="/me/clock" className={`b-mobile-clock${pathname.startsWith("/me/clock") ? " active" : ""}`} aria-label="Clock in or out">
            <IconClock width={24} height={24} />
          </Link>
        ) : null}
        {user.employeeId ? <MobileLink href="/me/attendance" label="Me" active={pathname.startsWith("/me")} icon={<IconUser width={22} height={22} />} /> : null}
        <button type="button" className="b-mobile-link" onClick={() => setDrawer(true)} aria-expanded={drawer}>
          <IconMenu width={22} height={22} /><span>Menu</span>
        </button>
      </nav>
      <Toaster />
      <Pwa userId={user.id} pushKey={pushKey} />
    </div>
  );
}

/**
 * The module's pages as tabs. As many as fit are shown; the rest sit under
 * "More", grouped under the module's headings. The open page is always one
 * of the visible tabs.
 */
function TabBar({ section, active, onGo, warm, count }: {
  section: NavSection; active: NavTab; onGo: (href: string) => void; warm: (href: string) => void; count: (t: NavTab) => number;
}) {
  const bar = useRef<HTMLElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  // Before measuring, show a safe handful; the layout effect corrects it before paint.
  const [fit, setFit] = useState(Math.min(section.tabs.length, 6));
  const [more, setMore] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const calc = () => {
      const el = bar.current, m = measure.current;
      if (!el || !m) return;
      const widths = [...m.children].map((c) => (c as HTMLElement).getBoundingClientRect().width);
      const moreW = 104, avail = el.clientWidth - 40;
      let used = 0, n = 0;
      for (let i = 0; i < widths.length; i++) {
        const rest = i + 1 < widths.length;
        if (used + widths[i] + (rest ? moreW : 0) > avail) break;
        used += widths[i]; n++;
      }
      setFit(Math.max(1, n));
    };
    calc();
    const ro = new ResizeObserver(calc);
    if (bar.current) ro.observe(bar.current);
    return () => ro.disconnect();
  }, [section]);

  useEffect(() => {
    if (!more) return;
    const away = (e: MouseEvent) => { if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMore(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMore(false); };
    document.addEventListener("mousedown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [more]);
  useEffect(() => { setMore(false); }, [active]);

  const all = section.tabs;
  let visible = all.slice(0, fit);
  if (!visible.includes(active) && fit < all.length) visible = [...all.slice(0, Math.max(0, fit - 1)), active];
  const hidden = all.filter((t) => !visible.includes(t));
  const groups: Array<{ name: string | null; tabs: NavTab[] }> = [];
  for (const t of hidden) {
    const g = groups.find((x) => x.name === (t.group ?? null));
    if (g) g.tabs.push(t); else groups.push({ name: t.group ?? null, tabs: [t] });
  }
  const hiddenCount = hidden.reduce((a, t) => a + count(t), 0);

  const tabLink = (t: NavTab, cls: string) => {
    const on = t === active;
    const n = count(t);
    return (
      <Link key={t.href} href={t.href} className={`${cls}${on ? " active" : ""}`} aria-current={on ? "page" : undefined}
        onClick={() => onGo(t.href)} onMouseEnter={() => warm(t.href)} onFocus={() => warm(t.href)}>
        <span>{t.label}</span>
        {n ? <span className="r-tab-count">{n > 99 ? "99+" : n}</span> : t.dot ? <span className="r-tab-dot" aria-label="Needs attention" /> : null}
      </Link>
    );
  };

  return (
    <nav className="r-tabs" aria-label={`${section.label} pages`} ref={bar}>
      <div className="r-tabs-measure" ref={measure} aria-hidden="true">
        {all.map((t) => <span key={t.href} className="r-tab"><span>{t.label}</span>{count(t) ? <span className="r-tab-count">{count(t)}</span> : null}</span>)}
      </div>
      {visible.map((t) => tabLink(t, "r-tab"))}
      {hidden.length ? (
        <div className="r-more" ref={moreRef}>
          <button type="button" className={`r-tab r-more-btn${more ? " open" : ""}${hidden.includes(active) ? " active" : ""}`} aria-haspopup="menu" aria-expanded={more} onClick={() => setMore((v) => !v)}>
            <span>More</span>{hiddenCount ? <span className="r-tab-count">{hiddenCount}</span> : null}<IconChevronDown width={14} height={14} />
          </button>
          {more ? (
            <div className="r-more-menu" role="menu">
              {groups.map((g, i) => (
                <div key={`${g.name}:${i}`} className="r-more-group">
                  {g.name ? <div className="r-more-heading">{g.name}</div> : null}
                  {g.tabs.map((t) => tabLink(t, "r-more-link"))}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </nav>
  );
}

function MobileDrawer({ open, sections, here, company, onClose, onGo, counts }: {
  open: boolean; sections: NavSection[]; here: ReturnType<typeof activeLocation>; company: string;
  onClose: () => void; onGo: (href: string) => void; counts: NavBadgeCounts | null;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const currentKey = here?.section.key ?? null;
  useEffect(() => { if (open) setExpanded(currentKey); }, [open, currentKey]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open, onClose]);
  return (
    <>
      {open ? <div className="b-scrim" onClick={onClose} aria-hidden="true" /> : null}
      <aside className={`r-drawer${open ? " open" : ""}`} aria-label="Navigation" aria-hidden={!open} {...(!open ? { inert: true } : {})}>
        <div className="r-drawer-head"><span className="r-mark" aria-hidden="true">B</span><span><strong>BOSS HR</strong><small>{company}</small></span></div>
        {sections.map((s) => {
          const Icon = ICONS[s.icon] ?? IconHome;
          const isOpen = expanded === s.key;
          const n = counts?.sections[s.key] ?? 0;
          return (
            <div key={s.key} className={`r-drawer-sec${currentKey === s.key ? " active" : ""}`}>
              <button type="button" className="r-drawer-row" onClick={() => setExpanded(isOpen ? null : s.key)} aria-expanded={isOpen}>
                <Icon width={20} height={20} /><span>{s.label}</span>{n ? <span className="r-badge static">{n}</span> : null}<IconChevronDown width={15} height={15} />
              </button>
              {isOpen ? (
                <div className="r-drawer-tabs">
                  {s.tabs.map((t) => (
                    <Link key={t.href} href={t.href} className={here?.tab === t ? "active" : undefined} onClick={() => onGo(t.href)}>{t.label}</Link>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </aside>
    </>
  );
}

/** Every page in the navigation, for "Go to…" in search. */
function pagesOf(sections: NavSection[]): QuickAction[] {
  const seen = new Set<string>();
  return sections.flatMap((s) => s.tabs.map((t) => ({
    label: s.tabs.length > 1 ? `${s.label} › ${t.label}` : s.label,
    href: t.href,
    keywords: `${s.label} ${t.group ?? ""} ${t.label}`,
  }))).filter((p) => (seen.has(p.href) ? false : (seen.add(p.href), true)));
}

function MobileLink({ href, label, icon, active, count }: { href: string; label: string; icon: ReactNode; active: boolean; count?: number }) {
  return (
    <Link href={href} className={`b-mobile-link${active ? " active" : ""}`} aria-current={active ? "page" : undefined}>
      <span className="b-mobile-icon">{icon}{count ? <span className="b-badge-dot">{count > 99 ? "99+" : count}</span> : null}</span>
      <span>{label}</span>
    </Link>
  );
}

function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  return { open, setOpen, ref };
}

function CreateMenu({ creates }: { creates: CreateAction[] }) {
  const { open, setOpen, ref } = usePopover();
  return (
    <div ref={ref} className="b-pop">
      <button type="button" className="btn primary b-new" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <IconPlus width={16} height={16} /><span className="b-new-text">New</span>
      </button>
      {open ? (
        <div className="b-menu b-create" role="menu">
          <div className="b-menu-title">Start something</div>
          {creates.map((c) => (
            <Link key={c.href} role="menuitem" href={c.href} className="b-create-item" onClick={() => setOpen(false)}>
              <span className="strong">{c.label}</span>
              <span className="text-xs muted">{c.hint}</span>
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function AvatarMenu({ user, theme }: { user: ShellUser; theme: string | null }) {
  const { open, setOpen, ref } = usePopover();
  return (
    <div ref={ref} className="b-pop">
      <button type="button" className="b-avatar-btn" aria-label="Account menu" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Avatar name={user.name} photoUrl={user.photoUrl} size={36} />
      </button>
      {open ? (
        <div className="b-menu" role="menu">
          <div className="b-menu-head">
            <Avatar name={user.name} photoUrl={user.photoUrl} size={44} />
            <div style={{ minWidth: 0 }}>
              <div className="strong" style={{ fontSize: 14 }}>{user.name}</div>
              {user.title ? <div className="text-xs muted">{user.title}</div> : null}
              <div className="text-xs subtle" style={{ wordBreak: "break-all" }}>{user.email}</div>
            </div>
          </div>
          {user.roles.length ? <div className="row gap-1 wrap" style={{ padding: "0 14px 10px" }}>{user.roles.map((r) => <span key={r} className="badge neutral" style={{ fontSize: 10.5 }}>{r}</span>)}</div> : null}
          <ThemePanel initial={theme} />
          <div className="b-menu-items">
            {user.employeeId ? <Link role="menuitem" href={`/directory/${user.employeeId}`} onClick={() => setOpen(false)}>View profile</Link> : null}
            {user.employeeId ? <Link role="menuitem" href="/me/preferences" onClick={() => setOpen(false)}>Preferences</Link> : null}
            <Link role="menuitem" href="/me/security" onClick={() => setOpen(false)}>Sign-in &amp; security</Link>
            <Link role="menuitem" href="/account/password" onClick={() => setOpen(false)}>Change password</Link>
            {/* On the way out, this device stops getting the person's notifications and offline clock-in. */}
            <form action={async () => { await forgetDevice(); await signOutEverywhere(); }}><button role="menuitem" type="submit">Sign out of all devices</button></form>
            <form action={async () => { await forgetDevice(); await signOut(); }}><button role="menuitem" type="submit" className="danger">Log out</button></form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
