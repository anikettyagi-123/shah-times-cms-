
"use client";

import { useEffect, useState } from "react";
import type { ElementType } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase/client";
import WriteNewsForm from "@/components/cms/write-news-form";
import CategoryManagement from "./category-management";
import TagManagement from "./tag-management";
import EpaperManagement from "@/components/cms/epaper-management";

import {
  Activity,
  Bell,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  FileText,
  Film,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Megaphone,
  Newspaper,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  Star,
  Tags,
  Users,
  Video,
  X,
  CircleHelp,
  UserRound,
  ChartNoAxesCombined,
  Clock3,
  ArrowUpRight,
} from "lucide-react";

type CmsRole = "admin" | "verifier" | "reporter";

type CmsUser = {
  uid: string;
  email: string;
  name: string;
  role: CmsRole;
};

type NavItem = {
  label: string;
  icon: ElementType;
  group: string;
  roles: CmsRole[];
};

const allRoles: CmsRole[] = ["admin", "verifier", "reporter"];
const adminVerifier: CmsRole[] = ["admin", "verifier"];
const adminOnly: CmsRole[] = ["admin"];

const navigation: NavItem[] = [
  { label: "Dashboard", icon: LayoutDashboard, group: "Overview", roles: allRoles },

  { label: "Write News", icon: FileText, group: "Content Management", roles: allRoles },
  { label: "All News", icon: Newspaper, group: "Content Management", roles: adminVerifier },
  { label: "Verification Queue", icon: ShieldCheck, group: "Content Management", roles: adminVerifier },
  { label: "Published News", icon: CheckCircle2, group: "Content Management", roles: adminVerifier },
  { label: "Drafts", icon: FileText, group: "Content Management", roles: allRoles },

  { label: "Videos", icon: Video, group: "Media", roles: allRoles },
  { label: "YouTube Shorts", icon: Clapperboard, group: "Media", roles: allRoles },
  { label: "E-paper", icon: BookOpen, group: "Media", roles: allRoles },

  { label: "Reporters", icon: Users, group: "People & Access", roles: adminOnly },
  { label: "Verifier Accounts", icon: ShieldCheck, group: "People & Access", roles: adminOnly },
  { label: "Reporter Applications", icon: UserRound, group: "People & Access", roles: adminOnly },

  { label: "Categories", icon: Tags, group: "Website Management", roles: adminOnly },
  { label: "Tags", icon: Tags, group: "Website Management", roles: adminOnly },
  { label: "Live News", icon: Radio, group: "Website Management", roles: adminVerifier },
  { label: "Special Coverage", icon: Star, group: "Website Management", roles: adminVerifier },
  { label: "Advertisements", icon: Megaphone, group: "Website Management", roles: adminOnly },

  { label: "Activity Logs", icon: Activity, group: "System", roles: adminOnly },
  { label: "Settings", icon: Settings, group: "System", roles: adminOnly },
];

const contentTypes = [
  { name: "Write News", description: "Create a Hindi news article", icon: Newspaper },
  { name: "Upload Video", description: "Submit a YouTube video link", icon: Video },
  { name: "Add Short", description: "Submit a YouTube Shorts link", icon: Film },
  { name: "Upload E-paper", description: "Upload PDF and create clippings", icon: BookOpen },
];

const groups = [
  "Overview",
  "Content Management",
  "Media",
  "People & Access",
  "Website Management",
  "System",
];

function getRoleLabel(role: CmsRole) {
  if (role === "admin") return "Administrator";
  if (role === "verifier") return "Verifier";
  return "Reporter";
}

export default function CmsDashboard({ user }: { user: CmsUser }) {
  const router = useRouter();

  const [activePage, setActivePage] = useState("Dashboard");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);

  const visibleNavigation = navigation.filter((item) =>
    item.roles.includes(user.role)
  );

  const filteredNavigation = visibleNavigation.filter((item) =>
    item.label.toLowerCase().includes(search.toLowerCase())
  );

  const displayName =
    user.name?.trim() || user.email.split("@")[0] || getRoleLabel(user.role);

  function navigate(label: string) {
    setActivePage(label);
    setMobileOpen(false);
    setSearch("");
  }

  async function handleLogout() {
    if (loggingOut) return;

    setLoggingOut(true);

    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
      });

      if (!response.ok) {
        throw new Error("Logout failed. Please try again.");
      }

      await signOut(auth);
      router.replace("/login");
      router.refresh();
    } catch (error) {
      console.error("Logout error:", error);
      alert("Unable to logout. Please try again.");
      setLoggingOut(false);
    }
  }

  return (
    <div className="cms-layout">
      {mobileOpen && (
        <button
          className="cms-overlay"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside className={`cms-sidebar ${mobileOpen ? "cms-sidebar-open" : ""}`}>
        <div className="cms-brand">
          <div className="cms-brand-mark">
            <Newspaper size={29} strokeWidth={1.7} />
          </div>

          <div>
            <div className="cms-brand-name">शाह टाइम्स</div>
            <div className="cms-brand-caption">NEWS CONTROL PANEL</div>
          </div>

          <button
            className="cms-icon-button cms-mobile-close"
            onClick={() => setMobileOpen(false)}
            aria-label="Close menu"
          >
            <X size={20} />
          </button>
        </div>

        <div className="cms-sidebar-content">
          <div className="cms-nav-search">
            <Search size={16} />

            <input
              placeholder="Search menu..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            {search && (
              <button onClick={() => setSearch("")} aria-label="Clear search">
                <X size={14} />
              </button>
            )}
          </div>

          {groups.map((group) => {
            const items = filteredNavigation.filter(
              (item) => item.group === group
            );

            if (!items.length) return null;

            return (
              <div className="cms-nav-group" key={group}>
                <div className="cms-nav-heading">{group}</div>

                {items.map((item) => {
                  const Icon = item.icon;
                  const active = activePage === item.label;

                  return (
                    <button
                      key={item.label}
                      onClick={() => navigate(item.label)}
                      className={`cms-nav-item ${active ? "active" : ""}`}
                    >
                      <Icon size={18} strokeWidth={1.8} />
                      <span>{item.label}</span>

                      {item.label === "Verification Queue" && (
                        <span className="cms-nav-indicator">•</span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        <div className="cms-sidebar-footer">
          <div className="cms-security-note">
            <ShieldCheck size={17} />
            <div>
              <strong>Secure Workspace</strong>
              <span>Role-based access</span>
            </div>
          </div>

          <div className="cms-version">SHAH TIMES CMS · V1.0</div>
        </div>
      </aside>

      <main className="cms-main">
        <header className="cms-topbar">
          <div className="cms-topbar-left">
            <button
              className="cms-icon-button cms-menu-toggle"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={22} />
            </button>

            <div className="cms-breadcrumb">
              <span>Shah Times</span>
              <ChevronRight size={14} />
              <strong>{activePage}</strong>
            </div>
          </div>

          <div className="cms-topbar-actions">
            <span className="cms-workspace-label">
              <span className="cms-status-dot" />
              CMS Workspace
            </span>

            <button className="cms-icon-button" aria-label="Help">
              <CircleHelp size={20} />
            </button>

            <button
              className="cms-icon-button notification-button"
              aria-label="Notifications"
            >
              <Bell size={20} />
            </button>

            <div className="cms-profile">
              <div className="cms-avatar">
                <UserRound size={19} />
              </div>

              <div className="cms-profile-text">
                <strong>{displayName}</strong>
                <span>{getRoleLabel(user.role)}</span>
              </div>

              <ChevronDown size={16} />

              <button
                className="cms-icon-button"
                onClick={handleLogout}
                disabled={loggingOut}
                aria-label="Logout"
                title={loggingOut ? "Logging out..." : "Logout"}
              >
                <LogOut size={18} />
              </button>
            </div>
          </div>
        </header>

        <div className="cms-page-content">
          {activePage === "Dashboard" ? (
            <DashboardHome onNavigate={navigate} role={user.role} />
          ) : activePage === "Write News" ? (
            <WriteNewsForm user={user} />
          ) : activePage === "Categories" && user.role === "admin" ? (
            <CategoryManagement />
          ) : activePage === "Tags" && user.role === "admin" ? (
            <TagManagement />
          ) : activePage === "E-paper" ? (
            <EpaperManagement />
          ) : (
            <section className="cms-placeholder">
              <div className="cms-placeholder-icon">
                {(() => {
                  const Icon =
                    visibleNavigation.find(
                      (item) => item.label === activePage
                    )?.icon ?? FileText;

                  return <Icon size={30} />;
                })()}
              </div>

              <span className="cms-eyebrow">SHAH TIMES MANAGEMENT</span>
              <h1>{activePage}</h1>

              <p>
                This module will be connected to Firebase with its own forms,
                permissions and verification workflow.
              </p>

              <button
                className="cms-button-primary"
                onClick={() => navigate("Dashboard")}
              >
                <LayoutDashboard size={17} />
                Return to Dashboard
              </button>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}

type DashboardNewsItem = {
  id: string;
  title: string;
  slug: string;
  category: string;
  status: string;
  authorName: string;
  reporterName: string;
  location: string;
  createdAt: number;
  publishedAt: number;
};

type DashboardPayload = {
  totals: {
    totalNews: number;
    pendingVerification: number;
    publishedNews: number;
    activeReporters: number;
  };
  recentNews: DashboardNewsItem[];
  publishedNews: DashboardNewsItem[];
};

function DashboardNewsRows({
  items,
  emptyText,
  loading,
}: {
  items: DashboardNewsItem[];
  emptyText: string;
  loading: boolean;
}) {
  if (loading) return <div className="cms-news-list-empty">Loading news…</div>;
  if (items.length === 0) return <div className="cms-news-list-empty">{emptyText}</div>;

  return (
    <div className="cms-dashboard-news-list">
      {items.map((item) => (
        <article className="cms-dashboard-news-row" key={item.id}>
          <div className="cms-dashboard-news-copy">
            <strong>{item.title}</strong>
            <span>
              {[item.category, item.reporterName || item.authorName, item.location]
                .filter(Boolean).join(" · ")}
            </span>
            <small>{item.createdAt ? new Date(item.createdAt).toLocaleString() : "Date not available"}</small>
          </div>
          <span className={`cms-news-status cms-news-status-${item.status.replace(/[^a-z0-9_-]/gi, "")}`}>
            {item.status.replaceAll("_", " ")}
          </span>
        </article>
      ))}
    </div>
  );
}

function DashboardHome({
  onNavigate,
  role,
}: {
  onNavigate: (label: string) => void;
  role: CmsRole;
}) {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/cms/dashboard", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load dashboard.");
        if (active) setData(result as DashboardPayload);
      })
      .catch((error) => {
        if (active) setDashboardError(
          error instanceof Error ? error.message : "Unable to load dashboard."
        );
      })
      .finally(() => {
        if (active) setDashboardLoading(false);
      });
    return () => { active = false; };
  }, []);

  const stats = [
    { label: "Total News", value: data?.totals.totalNews ?? "—", detail: "All newsroom articles", icon: Newspaper },
    { label: "Awaiting Verification", value: data?.totals.pendingVerification ?? "—", detail: "Pending submissions", icon: Clock3 },
    { label: "Published News", value: data?.totals.publishedNews ?? "—", detail: "Live articles", icon: CheckCircle2 },
    { label: "Active Reporters", value: data?.totals.activeReporters ?? "—", detail: "Approved accounts", icon: Users },
  ];
  const visibleStats = role === "reporter"
    ? stats.filter((stat) => stat.label !== "Active Reporters")
    : stats;

  return (
    <>
      <div className="cms-welcome-row">
        <div>
          <span className="cms-eyebrow">EDITORIAL MANAGEMENT</span>
          <h1>Dashboard</h1>
          <p>Manage your newsroom, content and digital publications.</p>
        </div>

        <div className="cms-date-label">
          <Globe size={16} />
          Shah Times Newsroom
        </div>
      </div>

      <div className="cms-stats-grid">
          {visibleStats.map((stat) => {
            const Icon = stat.icon;

            return (
              <article className="cms-stat-card" key={stat.label}>
                <div className="cms-stat-top">
                  <span>{stat.label}</span>
                  <div className="cms-stat-icon">
                    <Icon size={19} />
                  </div>
                </div>

                <div className="cms-stat-value">{stat.value}</div>
                <div className="cms-stat-detail">{stat.detail}</div>
              </article>
            );
          })}
      </div>

      {dashboardError && (
        <div className="cms-dashboard-load-error">{dashboardError}</div>
      )}

      <div className="cms-dashboard-grid">
        <section className="cms-panel cms-quick-panel">
          <div className="cms-panel-header">
            <div>
              <h2>Quick Actions</h2>
              <p>Start managing your content</p>
            </div>
            <ChartNoAxesCombined size={20} />
          </div>

          <div className="cms-quick-grid">
            {contentTypes.map((item) => {
              const Icon = item.icon;

              const target =
                item.name === "Write News"
                  ? "Write News"
                  : item.name === "Upload Video"
                    ? "Videos"
                    : item.name === "Add Short"
                      ? "YouTube Shorts"
                      : "E-paper";

              return (
                <button
                  className="cms-quick-card"
                  key={item.name}
                  onClick={() => onNavigate(target)}
                >
                  <div className="cms-quick-icon">
                    <Icon size={22} />
                  </div>

                  <strong>{item.name}</strong>
                  <span>{item.description}</span>
                  <ArrowUpRight className="cms-quick-arrow" size={17} />
                </button>
              );
            })}
          </div>
        </section>

        {role !== "reporter" && (
          <section className="cms-panel cms-queue-panel">
            <div className="cms-panel-header">
              <div>
                <h2>Verification Queue</h2>
                <p>Content requiring editorial review</p>
              </div>
              <ShieldCheck size={21} />
            </div>

            <div className="cms-empty-state">
              <div className="cms-empty-icon">
                <CheckCircle2 size={25} />
              </div>
              <strong>{dashboardLoading ? "Loading verification queue" : `${data?.totals.pendingVerification ?? 0} items awaiting verification`}</strong>
              <span>Open the verification queue to review pending submissions.</span>
            </div>

            <button
              className="cms-text-button"
              onClick={() => onNavigate("Verification Queue")}
            >
              Open verification queue <ArrowUpRight size={15} />
            </button>
          </section>
        )}

        {role === "reporter" && (
          <section className="cms-panel cms-queue-panel">
            <div className="cms-panel-header">
              <div>
                <h2>My Submissions</h2>
                <p>Track your submitted content</p>
              </div>
              <FileText size={21} />
            </div>

            <div className="cms-empty-state">
              <div className="cms-empty-icon">
                <Clock3 size={25} />
              </div>
              <strong>{dashboardLoading ? "Loading your submissions" : `${data?.totals.totalNews ?? 0} news item(s) in your account`}</strong>
              <span>Your submissions and publishing status are shown in the news lists below.</span>
            </div>

            <button
              className="cms-text-button"
              onClick={() => onNavigate("Drafts")}
            >
              Open my drafts <ArrowUpRight size={15} />
            </button>
          </section>
        )}
      </div>

      <div className="cms-dashboard-news-grid">
        <section className="cms-panel cms-dashboard-news-panel">
          <div className="cms-panel-header">
            <div>
              <h2>{role === "reporter" ? "My News" : "All News"}</h2>
              <p>Latest articles submitted to the newsroom</p>
            </div>
            <Newspaper size={21} />
          </div>
          <DashboardNewsRows
            loading={dashboardLoading}
            items={data?.recentNews ?? []}
            emptyText="No news articles have been created yet."
          />
          {role !== "reporter" && (
            <button className="cms-text-button" onClick={() => onNavigate("All News")}>
              View all news <ArrowUpRight size={15} />
            </button>
          )}
        </section>

        <section className="cms-panel cms-dashboard-news-panel">
          <div className="cms-panel-header">
            <div>
              <h2>Published News</h2>
              <p>Recently published articles</p>
            </div>
            <CheckCircle2 size={21} />
          </div>
          <DashboardNewsRows
            loading={dashboardLoading}
            items={data?.publishedNews ?? []}
            emptyText="No articles have been published yet."
          />
          {role !== "reporter" && (
            <button className="cms-text-button" onClick={() => onNavigate("Published News")}>
              View published news <ArrowUpRight size={15} />
            </button>
          )}
        </section>
      </div>

      {role !== "reporter" && (
        <section className="cms-panel cms-activity-panel">
          <div className="cms-panel-header">
            <div>
              <h2>Recent Activity</h2>
              <p>Latest actions across your newsroom</p>
            </div>
            <Activity size={21} />
          </div>

          <div className="cms-empty-state cms-activity-empty">
            <Activity size={24} />
            <span>
              Activity records will appear here once Firebase activity logging
              is connected.
            </span>
          </div>
        </section>
      )}

      <footer className="cms-footer">
        <span>© {new Date().getFullYear()} Shah Times. All rights reserved.</span>
        <span>Editorial Control Panel</span>
      </footer>
    </>
  );
}
