import { useBrand } from "../../hooks/branding";
import { Sections, Theme } from "./Preferences";
import { Welcome } from "../../pages/HomePanels";
import Briefing from "./Briefing";
import { Suspense, createElement, useEffect, useState, useRef } from "react";
import { QrCode } from "lucide-react";
import { Menu, Search, Bell } from "lucide-react";
import FindPage from "./FindPage";
import { navigation } from "./navigation";
import { ScrollText } from "lucide-react";
import { Landmark } from "lucide-react";
import { HeartHandshake } from "lucide-react";
import { IdCard, FileCheck2, Building2, UsersRound, BriefcaseBusiness } from "lucide-react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { PanelLeft, LogOut, Settings, UserRound, LayoutDashboard, ShieldCheck } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { message } from "../../api/http";
import { roles } from "../../utils/roles";
import { menu } from "../../features/registrar/resources";
import { academicMenu } from "../../features/academics/menu";
import { teachingMenu } from "../../features/teaching/data";
import { opsMenu } from "../../features/operations/menu";
import { Brand, Modal, Button } from "../ui";
const links = [
  ["/inbox", "Inbox", Bell, "notices"],
  ["/", "Overview", LayoutDashboard, "dashboard"],
  ["/services", "Student requests", ScrollText, "services"],
  ["/desk", "Academic desk", QrCode, "desk"],
  ["/support", "Student support", HeartHandshake, "support"],
  ["/registry", "College records", ScrollText, "registry"],
  ["/institution", "Institution", Landmark, "institution"],
  ["/exams", "Examinations", FileCheck2, "exams"],
  ["/campus", "Campus services", Building2, "campus"],
  ["/family", "Family portal", UsersRound, "family"],
  ["/careers", "Careers", BriefcaseBusiness, "careers"],
  ...academicMenu,
  ...teachingMenu,
  ...opsMenu,
  ...menu,
  ["/profile", "My profile", UserRound, "profile"],
  ["/documents", "My documents", IdCard, "documents"],
  ["/access", "Permissions", ShieldCheck, "profile"],
  ["/settings", "System settings", Settings, "settings"],
];
export default function Shell() {
  const brand = useBrand();
  const { user, can, signOut, announce } = useAuth();
  const [collapsed, toggle] = useState(false);
  const [mobile, drawer] = useState(false);
  const [leaving, confirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const { pathname } = useLocation();
  const previousPath = useRef(pathname);
  const workspace = useRef(null);
  useEffect(() => {
    if (previousPath.current !== pathname && !document.querySelector("dialog[open]")) {
      workspace.current?.focus({ preventScroll: true });
    }
    previousPath.current = pathname;
  }, [pathname]);
  async function logout() {
    setBusy(true);
    try {
      await signOut();
    } catch (e) {
      announce(message(e));
      setBusy(false);
    }
  }
  const [search, find] = useState(false);
  const { allowed, grouped, quick } = navigation(links, user.role, can);
  const current = allowed.find(([url]) => url === pathname)?.[1];
  useEffect(() => {
    document.title = (current || "Workspace") + " · Sidex OS";
    window.scrollTo(0, 0);
    return () => {
      document.title = "Sidex OS · College portal";
    };
  }, [pathname, current]);
  useEffect(() => {
    function shortcut(event) {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        event.preventDefault();
        find(true);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  const nav = (
    <nav aria-label="Workspace" className="workspace-nav">
      <Sections
        key={user.email}
        account={user.id}
        groups={grouped}
        allowed={allowed}
        path={pathname}
        close={() => drawer(false)}
        icons={collapsed && !mobile}
      />{" "}
      <button
        title="Sign out"
        aria-label="Sign out"
        onClick={() => {
          drawer(false);
          confirm(true);
        }}
      >
        <LogOut size={18} />
        <span>Sign out</span>
      </button>
    </nav>
  );
  return (
    <div className={"shell " + (collapsed ? "collapsed" : "")}>
      <a className="skip" href="#workspace-content">
        Skip to content
      </a>
      <header className="sticky top-0 z-20 backdrop-blur-xl">
        <div>
          <button
            aria-label="Toggle sidebar"
            aria-expanded={!collapsed}
            className="hidden md:block"
            onClick={() => toggle(!collapsed)}
          >
            <PanelLeft size={21} />
          </button>
          <NavLink to="/" aria-label="Sidex OS home">
            <Brand />
          </NavLink>
          {brand.name && (
            <span className="hidden xl:flex items-center gap-2 max-w-40 text-sm">
              {brand.logo && <img alt="" className="size-7 object-contain" src={brand.logo} />}
              <span className="truncate">{brand.name}</span>
            </span>
          )}
          <button
            className="find-trigger"
            aria-label="Find a page"
            aria-keyshortcuts="Control+k Meta+k"
            onClick={() => find(true)}
          >
            <Search size={17} />
            <span>Find a page</span>
            <kbd>{navigator.platform.includes("Mac") ? "⌘ K" : "Ctrl K"}</kbd>
          </button>
          {can("read", "notices") && (
            <NavLink to="/inbox" aria-label="Inbox" className="hidden sm:inline-flex p-2">
              <Bell size={19} />
            </NavLink>
          )}
          <span id="session-slot" className="hidden xl:block" />
          <Theme />
          <span className="role-label hidden md:inline text-sm">{roles[user.role][0]}</span>
          <details
            className="profile-menu"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.currentTarget.open = false;
                e.currentTarget.querySelector("summary").focus();
              }
            }}
          >
            <summary className="avatar" aria-label="My account">
              {user.name.slice(0, 1)}
            </summary>
            <div
              onClick={(e) => {
                e.currentTarget.parentElement.open = false;
              }}
            >
              <NavLink to="/profile">My profile</NavLink>
              <NavLink to="/access">Permissions</NavLink>
              <NavLink to="/change-password">Change password</NavLink>
              <button onClick={() => confirm(true)}>Sign out</button>
            </div>
          </details>
        </div>
      </header>
      <div className="workspace">
        <aside className="hidden md:block">{nav}</aside>
        <main
          ref={workspace}
          aria-label={current || "Workspace"}
          id="workspace-content"
          tabIndex={-1}
          key={pathname}
        >
          {current && pathname !== "/" && (
            <nav aria-label="Breadcrumb" className="crumb">
              <NavLink to={user.role === "parent" ? "/family" : "/"}>Home</NavLink> / {current}
            </nav>
          )}
          {pathname === (user.role === "parent" ? "/family" : "/") && can("read", "notices") && (
            <>
              <Welcome user={user} links={allowed} />
              {user.role === "parent" && <Briefing key={user.email} />}
            </>
          )}{" "}
          {user.renewBy && Date.parse(user.renewBy) - Date.now() <= 30 * 86400000 && (
            <p role="status">
              Subscription renewal date · {user.renewBy}. Contact Antimatra Lab in System settings.
            </p>
          )}
          {user.subscription === "read-only" && (
            <p role="status">
              Read-only access. Contact your institution administrator about renewal.
            </p>
          )}
          <Suspense fallback={<p role="status">Loading page...</p>}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <nav className="dock" aria-label="Quick links">
        {quick.map(([path, label, Icon]) => (
          <NavLink key={path} to={path} end aria-label={label}>
            {createElement(Icon, { size: 20 })}
            <span>
              {{
                "/": "Home",
                "/registry": "Records",
                "/institution": "Office",
                "/timetable": "Schedule",
                "/assignments": "Tasks",
                "/performance": "Results",
                "/family": "Family",
                "/profile": "Profile",
                "/support": "Support",
              }[path] || label}
            </span>
          </NavLink>
        ))}
        <button aria-expanded={mobile} onClick={() => drawer(true)}>
          <Menu size={20} />
          Menu
        </button>
      </nav>
      {mobile && (
        <Modal title="Navigation" onClose={() => drawer(false)}>
          {nav}
        </Modal>
      )}
      {search && <FindPage links={allowed} close={() => find(false)} />}
      {leaving && (
        <Modal title="Sign out of Sidex OS?" onClose={() => confirm(false)}>
          <div className="flex justify-end items-center gap-6">
            <button onClick={() => confirm(false)}>Cancel</button>
            <Button busy={busy} onClick={logout}>
              Sign out
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
