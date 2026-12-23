import React, { useRef } from 'react';
import {
  BookOpen,
  CalendarRange,
  CheckSquare,
  ClipboardList,
  Download,
  FolderKanban,
  KeyRound,
  LayoutDashboard,
  LogOut,
  RotateCcw,
  ShieldCheck,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { AuthUser, NavSection, Project, Task, UserRole } from '../types';
import {
  calculateProjectProgress,
  isProjectOverdue,
  sortProjectsOverdueAndRecency,
} from '../utils/formatters';
import { Avatar } from './Avatar';

interface SidebarProps {
  currentUser: AuthUser;
  activeSection: NavSection;
  selectedProjectId: string | null;
  projects: Project[];
  tasks: Task[];
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNavigate: (section: NavSection, projectId?: string | null) => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onRequestReset: () => void;
  onOpenChangePassword: () => void;
  onLogout: () => void;
}

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Quản trị viên',
  member: 'Thành viên',
  viewer: 'Người xem',
};

export const Sidebar: React.FC<SidebarProps> = ({
  currentUser,
  activeSection,
  selectedProjectId,
  projects,
  tasks,
  mobileOpen,
  onCloseMobile,
  onNavigate,
  onExportJson,
  onImportJson,
  onRequestReset,
  onOpenChangePassword,
  onLogout,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isAdmin = currentUser.role === 'admin';

  const canEditWork = isAdmin || currentUser.role === 'member';

  const navItems: {
    id: NavSection;
    label: string;
    icon: React.FC<{ className?: string }>;
  }[] = [
    { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
    { id: 'general-plan', label: 'Kế hoạch chung', icon: CalendarRange },
    { id: 'personal-plan', label: 'Kế hoạch cá nhân', icon: ClipboardList },
    ...(canEditWork
      ? [
          {
            id: 'catalog' as NavSection,
            label: 'Danh mục công việc',
            icon: BookOpen,
          },
        ]
      : []),
    { id: 'tasks', label: 'Công việc', icon: CheckSquare },
    { id: 'projects', label: 'Dự án', icon: FolderKanban },
    { id: 'team', label: 'Nhân sự', icon: Users },
    ...(isAdmin
      ? [{ id: 'accounts' as NavSection, label: 'Tài khoản', icon: ShieldCheck }]
      : []),
  ];

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportJson(file);
      e.target.value = '';
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      {/* Brand Wordmark */}
      <div className="flex h-15 items-center justify-between px-5 border-b border-slate-200 shrink-0">
        <button
          type="button"
          onClick={() => {
            onNavigate('overview', null);
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-xs font-bold text-white">
            HG
          </span>
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Hoàng Gia
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
          aria-label="Đóng thanh điều hướng"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Main Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <nav aria-label="Điều hướng chính" className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              activeSection === item.id && !(item.id === 'projects' && selectedProjectId);

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id, null);
                  onCloseMobile();
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? 'text-blue-600' : 'text-slate-400'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Quick Project Workspaces */}
        <div className="pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between px-3 pb-2">
            <span className="text-xs font-semibold text-slate-500">
              Không gian dự án
            </span>
            <span className="text-xs text-slate-400 tabular-nums">
              {projects.length}
            </span>
          </div>

          {projects.length === 0 ? (
            <p className="px-3 py-2 text-xs text-slate-400">
              Chưa có dự án nào
            </p>
          ) : (
            <div className="space-y-0.5">
              {sortProjectsOverdueAndRecency(projects, tasks).map((proj) => {
                const { percentage } = calculateProjectProgress(proj.id, tasks);
                const overdue = isProjectOverdue(proj, tasks);
                const isSelected =
                  activeSection === 'projects' && selectedProjectId === proj.id;

                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => {
                      onNavigate('projects', proj.id);
                      onCloseMobile();
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                      isSelected
                        ? 'bg-slate-100 font-semibold text-slate-900'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <span className="truncate">{proj.name}</span>
                    <span
                      className={`shrink-0 font-mono text-[11px] tabular-nums ${
                        overdue ? 'font-semibold text-rose-600' : 'text-slate-400'
                      }`}
                    >
                      {percentage}%
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Data Backup & Account Controls */}
      <div className="border-t border-slate-200 p-3 space-y-2.5 bg-slate-50/70">
        <div className={isAdmin ? 'grid grid-cols-2 gap-1.5' : ''}>
          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-slate-500 shrink-0" />
            <span>Xuất JSON</span>
          </button>

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                <span>Nhập JSON</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
                aria-label="Chọn tệp JSON để nhập dữ liệu"
              />
            </>
          )}
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={onRequestReset}
            className="flex w-full items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            <span>Khôi phục dữ liệu mẫu</span>
          </button>
        )}

        {/* Signed-in User Box */}
        <div className="pt-2.5 border-t border-slate-200 space-y-2">
          <div className="flex items-center gap-2.5 px-1">
            <Avatar
              name={currentUser.name}
              color={isAdmin ? '#1E40AF' : '#334155'}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-slate-900">
                {currentUser.name}
              </div>
              <div className="truncate text-[11px] text-slate-500">
                {ROLE_LABELS[currentUser.role]}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                onOpenChangePassword();
                onCloseMobile();
              }}
              className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
            >
              <KeyRound className="h-3 w-3 text-slate-500 shrink-0" />
              <span>Đổi mật khẩu</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-50 whitespace-nowrap"
            >
              <LogOut className="h-3 w-3 shrink-0" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-64 lg:shrink-0">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full shadow-xl">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};
