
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
import NewsManagement, { type ManagedNews } from "@/components/cms/news-management";
import YoutubeMediaManager from "@/components/cms/youtube-media-manager";
import LiveNewsManager from "@/components/cms/live-news-manager";
import SpecialCoverageManager from "@/components/cms/special-coverage-manager";
import AdminAccountsManager from "@/components/cms/admin-accounts-manager";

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
  { label: "Admin Accounts", icon: ShieldCheck, group: "People & Access", roles: adminOnly },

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
  { name: "Live News", description: "Publish a live ticker update", icon: Radio },
  { name: "Special Coverage", description: "Group multiple stories under one cover", icon: Star },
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
  const [editingNews, setEditingNews] = useState<ManagedNews | null>(null);
  const [newsReturnPage, setNewsReturnPage] = useState("All News");

  const visibleNavigation = navigation.filter((item) =>
    item.roles.includes(user.role)
  );

  const filteredNavigation = visibleNavigation.filter((item) =>
    item.label.toLowerCase().includes(search.toLowerCase())
  );

  const displayName =
    user.name?.trim() || user.email.split("@")[0] || getRoleLabel(user.role);

  function navigate(label: string) {
    if (label !== "Write News") setEditingNews(null);
    setActivePage(label);
    setMobileOpen(false);
    setSearch("");
  }

  function handleEditNews(item: ManagedNews) {
    setNewsReturnPage(activePage === "Published News" ? "Published News" : activePage === "Drafts" ? "Drafts" : "All News");
    setEditingNews(item);
    setActivePage("Write News");
    setMobileOpen(false);
  }

  function finishNewsEdit() {
    setEditingNews(null);
    setActivePage(newsReturnPage);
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

      // Clear both the server session cookie and the Firebase browser session.
      await signOut(auth).catch((error) => {
        console.warn("Firebase client sign-out did not finish:", error);
      });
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
            <WriteNewsForm
              key={editingNews?.id ?? "new-news"}
              user={user}
              existingNews={editingNews}
              onCancel={editingNews ? finishNewsEdit : undefined}
              onSaved={editingNews ? finishNewsEdit : undefined}
            />
          ) : activePage === "All News" ? (
            <NewsManagement scope="all" onEdit={handleEditNews} />
          ) : activePage === "Published News" ? (
            <NewsManagement scope="published" onEdit={handleEditNews} />
          ) : activePage === "Drafts" ? (
            <NewsManagement scope="drafts" onEdit={handleEditNews} />
          ) : activePage === "Videos" ? (
            <YoutubeMediaManager kind="video" />
          ) : activePage === "YouTube Shorts" ? (
            <YoutubeMediaManager kind="short" />
          ) : activePage === "Live News" ? (
            <LiveNewsManager />
          ) : activePage === "Special Coverage" ? (
            <SpecialCoverageManager />
          ) : activePage === "Admin Accounts" && user.role === "admin" ? (
            <AdminAccountsManager />
          ) : activePage === "Categories" && user.role === "admin" ? (
            <CategoryManagement />
          ) : activePage === "Tags" && user.role === "admin" ? (
            <TagManagement />
          ) : activePage === "E-paper" ? (
            <EpaperManagement canManage={user.role !== "reporter"} />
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
  status: string;
  createdAt: number;
};

type DashboardData = {
  totals: {
    totalNews: number;
    pendingVerification: number;
    publishedNews: number;
    activeReporters: number;
  };
  recentNews: DashboardNewsItem[];
};

function DashboardHome({
  onNavigate,
  role,
}: {
  onNavigate: (label: string) => void;
  role: CmsRole;
}) {
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadDashboard() {
      setDashboardLoading(true);
      setDashboardError("");
      try {
        const response = await fetch("/api/cms/dashboard", {
          method: "GET",
          cache: "no-store",
          headers: { Accept: "application/json" },
        });
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload?.error || "Unable to load dashboard statistics.");
        }
        if (!cancelled) setDashboardData(payload as DashboardData);
      } catch (error) {
        if (!cancelled) {
          setDashboardError(error instanceof Error ? error.message : "Unable to load dashboard statistics.");
        }
      } finally {
        if (!cancelled) setDashboardLoading(false);
      }
    }

    void loadDashboard();
    return () => { cancelled = true; };
  }, []);

  const totals = dashboardData?.totals;
  const stats = [
    { label: "Total News", value: totals ? String(totals.totalNews) : dashboardLoading ? "…" : "—", detail: "All news articles in Firebase", icon: Newspaper },
    { label: "Awaiting Verification", value: totals ? String(totals.pendingVerification) : dashboardLoading ? "…" : "—", detail: "Submissions awaiting review", icon: Clock3 },
    { label: "Published News", value: totals ? String(totals.publishedNews) : dashboardLoading ? "…" : "—", detail: "Published articles", icon: CheckCircle2 },
    { label: "Active Reporters", value: totals ? String(totals.activeReporters) : dashboardLoading ? "…" : "—", detail: "Active reporter accounts", icon: Users },
  ];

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

      {role !== "reporter" && (
        <div className="cms-stats-grid">
          {stats.map((stat) => {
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
                      : item.name === "Live News"
                        ? "Live News"
                        : item.name === "Special Coverage"
                          ? "Special Coverage"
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
                <p>Latest newsroom submissions</p>
              </div>
              <ShieldCheck size={21} />
            </div>

            {dashboardError ? (
              <div className="cms-empty-state">
                <strong>Dashboard data could not be loaded</strong>
                <span>{dashboardError}</span>
                <button className="cms-text-button" onClick={() => window.location.reload()}>Retry</button>
              </div>
            ) : dashboardLoading ? (
              <div className="cms-empty-state">
                <Clock3 size={24} />
                <span>Loading newsroom statistics…</span>
              </div>
            ) : (dashboardData?.recentNews?.length ?? 0) > 0 ? (
              <div className="cms-dashboard-recent-list">
                {dashboardData!.recentNews.slice(0, 5).map((item) => (
                  <div className="cms-dashboard-recent-item" key={item.id}>
                    <div>
                      <strong>{item.title || "Untitled news"}</strong>
                      <span>{item.status.replaceAll("_", " ")}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="cms-empty-state">
                <div className="cms-empty-icon"><CheckCircle2 size={25} /></div>
                <strong>No news articles yet</strong>
                <span>New submissions will appear here.</span>
              </div>
            )}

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
              <strong>Your submissions will appear here</strong>
              <span>Submission status will be connected to Firebase.</span>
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
