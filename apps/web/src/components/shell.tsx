"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { NavSection, NavTab, NavZone } from "@/lib/nav";
import { signOut, signOutEverywhere } from "@/app/actions/auth";
import { SearchPalette, openSearch, type QuickAction } from "./search-palette";
import { Avatar } from "./avatar";
import {
  IconHome, IconUser, IconInbox, IconTeam, IconDollarCircle, IconOrg, IconEngage, IconUsers, IconUserPlus,
  IconTarget, IconTimer, IconWallet, IconLedger, IconSettings, IconBell, IconMenu, IconAlarm, IconGraduationCap, IconChart,
  IconChevronDown, IconPlus, IconSearch, IconShield, IconClock,
} from "./icons";

const ICONS: Record<string, (p: { className?: string; width?: number; height?: number }) => ReactNode> = {
  home: IconHome, user: IconUser, inbox: IconInbox, team: IconTeam, finance: IconDollarCircle, org: IconOrg,
  engage: IconEngage, people: IconUsers, hire: IconUserPlus, performance: IconTarget, projects: IconTimer,
  payroll: IconWallet, ledger: IconLedger, settings: IconSettings, time: IconAlarm, learn: IconGraduationCap, analytics: IconChart,
  visitors: IconShield,
};

const ZONE_LABEL: Record<NavZone, string> = { you: "You", company: "Company", work: "Workspaces" };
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

export interface ShellUser { name: string; email: string; roles: string[]; title: string | null; employeeId: string | null; photoUrl: string | null }
export interface CreateAction { label: string; href: string; hint: string }

const SIDEBAR_COOKIE = "boss_sidebar";

/**
 * The BOSS HR frame: a light sidebar of sections that open in place into
 * their grouped pages, a slim top bar with where-you-are, search, "New",
 * notifications and the account menu, and — on a phone — a bottom bar with
 * the four things people do most (home, inbox, clock in, their own space).
 */
export function AppShell({ sections, user, company, notifications, actions, creates, settingsHref, initialCollapsed, children }: {
  sections: NavSection[]; user: ShellUser; company: string; notifications: number; actions: QuickAction[];
  /** The "New" menu: things this viewer can start. */
  creates: CreateAction[];
  /** The organisation settings, at the foot of the sidebar, for those who manage them. */
  settingsHref: string | null;
  /** The viewer chose the narrow sidebar last time (a cookie, so the server renders it that way). */
  initialCollapsed: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const search = useSearchParams();
  const here = activeLocation(sections, pathname, search);
  const [drawer, setDrawer] = useState(false);
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const side = useRef<HTMLElement>(null);

  useEffect(() => { setDrawer(false); }, [pathname]);
  // Keep the current page in view on a long sidebar.
  useEffect(() => { side.current?.querySelector(".b-sub-link.active, .b-sec-link.active")?.scrollIntoView({ block: "nearest" }); }, [pathname]);
  useEffect(() => {
    if (!drawer) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawer(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [drawer]);

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      const next = !c;
      document.cookie = `${SIDEBAR_COOKIE}=${next ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
      return next;
    });
  };
  const toggleSection = (key: string) => setOpened((o) => {
    const n = new Set(o);
    if (n.has(key)) n.delete(key); else n.add(key);
    return n;
  });

  const zones = useMemo(() => {
    const order: NavZone[] = ["you", "company", "work"];
    return order.map((z) => ({ zone: z, sections: sections.filter((s) => (s.zone ?? "you") === z) })).filter((z) => z.sections.length);
  }, [sections]);

  const inbox = sections.find((s) => s.key === "inbox");
  const crumbs = here ? breadcrumb(here.section, here.tab) : null;

  return (
    <div className={`b-shell${collapsed ? " is-collapsed" : ""}${drawer ? " drawer-open" : ""}`}>
      <a href="#main" className="b-skip">Skip to content</a>
      <aside ref={side} className="b-side" aria-label="Main navigation">
        <div className="b-side-head">
          <Link href="/" className="b-brand" aria-label="BOSS HR home">
            <span className="b-brand-mark" aria-hidden="true">B</span>
            <span className="b-brand-text">
              <span className="b-brand-name">BOSS HR</span>
              <span className="b-brand-company" title={company}>{company}</span>
            </span>
          </Link>
        </div>
        <button type="button" className="b-side-search" onClick={() => openSearch()} aria-label="Search people, pages and actions">
          <IconSearch width={16} height={16} />
          <span className="b-side-label">Search</span>
          <kbd className="b-kbd">⌘K</kbd>
        </button>
        <nav className="b-nav" aria-label="Main">
          {zones.map(({ zone, sections: list }) => (
            <div key={zone} className="b-zone">
              <div className="b-zone-label">{ZONE_LABEL[zone]}</div>
              {list.map((s) => (
                <SidebarSection key={s.key} section={s} active={here?.section.key === s.key} activeTab={here?.section.key === s.key ? here.tab : null}
                  open={here?.section.key === s.key || opened.has(s.key)} onToggle={() => toggleSection(s.key)} />
              ))}
            </div>
          ))}
        </nav>
        <div className="b-side-foot">
          {settingsHref ? (
            <Link href={settingsHref} className={`b-foot-link${pathname.startsWith("/admin/settings") || pathname.startsWith("/admin/roles") ? " active" : ""}`} title="Settings">
              <IconSettings width={18} height={18} /><span className="b-side-label">Settings</span>
            </Link>
          ) : null}
          <button type="button" className="b-foot-link b-collapse" onClick={toggleCollapsed} aria-pressed={collapsed} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9 4v16" />{collapsed ? <path d="m13 10 2 2-2 2" /> : <path d="m15 10-2 2 2 2" />}
            </svg>
            <span className="b-side-label">{collapsed ? "Expand" : "Collapse"}</span>
          </button>
        </div>
      </aside>
      {drawer ? <div className="b-scrim" onClick={() => setDrawer(false)} aria-hidden="true" /> : null}

      <div className="b-main">
        <header className="b-top">
          <button type="button" className="b-icon-btn b-menu-btn" aria-label="Open navigation" aria-expanded={drawer} onClick={() => setDrawer((v) => !v)}><IconMenu /></button>
          <nav className="b-crumbs" aria-label="Breadcrumb">
            {crumbs ? (
              <ol>
                <li><Link href={crumbs.section.href}>{crumbs.section.label}</Link></li>
                {crumbs.group ? <li className="b-crumb-group">{crumbs.group}</li> : null}
                {crumbs.tab ? <li aria-current="page">{crumbs.tab.label}</li> : null}
              </ol>
            ) : <ol><li aria-current="page">{company}</li></ol>}
          </nav>
          <div className="b-top-spacer" />
          <SearchPalette actions={actions} pages={pagesOf(sections)} />
          {creates.length ? <CreateMenu creates={creates} /> : null}
          <Link href="/inbox/notifications" className="b-icon-btn" aria-label={`Notifications${notifications ? `, ${notifications} unread` : ""}`} title="Notifications">
            <IconBell width={20} height={20} />
            {notifications > 0 ? <span className="b-badge-dot">{notifications > 99 ? "99+" : notifications}</span> : null}
          </Link>
          <AvatarMenu user={user} />
        </header>
        <main id="main" className="content" tabIndex={-1}>{children}</main>
      </div>

      <nav className="b-mobilebar" aria-label="Quick">
        <MobileLink href="/" label="Home" active={pathname === "/"} icon={<IconHome width={22} height={22} />} />
        <MobileLink href="/inbox" label="Inbox" active={pathname.startsWith("/inbox")} icon={<IconInbox width={22} height={22} />} count={inbox?.count} />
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
    </div>
  );
}

function breadcrumb(section: NavSection, tab: NavTab) {
  // A section with one page needs no second crumb; the first page of Home is the section itself.
  const single = section.tabs.length <= 1;
  return { section, group: single ? null : tab.group ?? null, tab: single ? null : tab };
}

/** Every page in the sidebar, for "Go to…" in search. */
function pagesOf(sections: NavSection[]): QuickAction[] {
  const seen = new Set<string>();
  return sections.flatMap((s) => s.tabs.map((t) => ({
    label: s.tabs.length > 1 ? `${s.label} › ${t.label}` : s.label,
    href: t.href,
    keywords: `${s.label} ${t.group ?? ""} ${t.label}`,
  }))).filter((p) => (seen.has(p.href) ? false : (seen.add(p.href), true)));
}

function SidebarSection({ section, active, activeTab, open, onToggle }: {
  section: NavSection; active: boolean; activeTab: NavTab | null; open: boolean; onToggle: () => void;
}) {
  const Icon = ICONS[section.icon] ?? IconHome;
  const many = section.tabs.length > 1;
  // Pages grouped under their headings, in order; ungrouped pages first.
  const groups: Array<{ name: string | null; tabs: NavTab[] }> = [];
  for (const t of section.tabs) {
    const name = t.group ?? null;
    const last = groups[groups.length - 1];
    if (last && last.name === name) last.tabs.push(t); else groups.push({ name, tabs: [t] });
  }
  const subId = `b-sub-${section.key}`;
  return (
    <div className={`b-sec${active ? " active" : ""}${open && many ? " open" : ""}`}>
      <div className="b-sec-row">
        <Link href={section.href} className={`b-sec-link${active ? " active" : ""}`} aria-current={active && !many ? "page" : undefined} title={section.label}>
          <span className="b-sec-icon"><Icon width={19} height={19} />{section.count ? <span className="b-sec-dot" aria-hidden="true" /> : null}</span>
          <span className="b-side-label">{section.label}</span>
          {section.count ? <span className="b-count" aria-label={`${section.count} pending`}>{section.count > 99 ? "99+" : section.count}</span> : null}
        </Link>
        {many ? (
          <button type="button" className="b-sec-toggle" onClick={onToggle} aria-expanded={open} aria-controls={subId} aria-label={`${open ? "Hide" : "Show"} ${section.label} pages`}>
            <IconChevronDown width={15} height={15} />
          </button>
        ) : null}
      </div>
      {many ? (
        <div id={subId} className="b-sub" role="group" aria-label={section.label}>
          <div className="b-sub-title">{section.label}</div>
          {groups.map((g, gi) => (
            <div key={`${g.name ?? "-"}:${gi}`} className="b-sub-group">
              {g.name ? <div className="b-sub-heading">{g.name}</div> : null}
              {g.tabs.map((t) => {
                const on = activeTab === t;
                return (
                  <Link key={t.href} href={t.href} className={`b-sub-link${on ? " active" : ""}`} aria-current={on ? "page" : undefined}>
                    <span className="b-sub-text">{t.label}</span>
                    {t.count ? <span className="b-count subtle">{t.count > 99 ? "99+" : t.count}</span> : null}
                    {t.dot && !t.count ? <span className="b-dot" aria-label="Needs attention" /> : null}
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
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

function AvatarMenu({ user }: { user: ShellUser }) {
  const { open, setOpen, ref } = usePopover();
  return (
    <div ref={ref} className="b-pop">
      <button type="button" className="b-avatar-btn" aria-label="Account menu" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Avatar name={user.name} photoUrl={user.photoUrl} size={34} />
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
          <div className="b-menu-items">
            {user.employeeId ? <Link role="menuitem" href={`/directory/${user.employeeId}`} onClick={() => setOpen(false)}>View profile</Link> : null}
            {user.employeeId ? <Link role="menuitem" href="/me/preferences" onClick={() => setOpen(false)}>Preferences</Link> : null}
            <Link role="menuitem" href="/account/password" onClick={() => setOpen(false)}>Change password</Link>
            <form action={signOutEverywhere}><button role="menuitem" type="submit">Sign out of all devices</button></form>
            <form action={signOut}><button role="menuitem" type="submit" className="danger">Log out</button></form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

