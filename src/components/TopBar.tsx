import React from 'react';
import { ChevronRight, Menu, Plus } from 'lucide-react';
import {
  ActivityNotification,
  NavSection,
  Project,
  UserRole,
} from '../types';
import { NotificationBell } from './NotificationBell';

interface TopBarProps {
  userRole: UserRole;
  activeSection: NavSection;
  selectedProject: Project | null;
  notifications: ActivityNotification[];
  notificationLastSeenAt: string | null;
  markingNotifications?: boolean;
  onSelectNotification: (notification: ActivityNotification) => void;
  onMarkAllNotificationsRead: () => void;
  onOpenMobileMenu: () => void;
  onNavigate: (section: NavSection, projectId?: string | null) => void;
  onPrimaryAction: () => void;
}

const SECTION_LABELS: Record<NavSection, string> = {
  overview: 'Tổng quan',
  'general-plan': 'Kế hoạch chung',
  'personal-plan': 'Kế hoạch cá nhân',
  tasks: 'Quản lý công việc',
  projects: 'Danh sách dự án',
  team: 'Nhân sự',
  catalog: 'Danh mục công việc',
  accounts: 'Tài khoản truy cập',
};

export const TopBar: React.FC<TopBarProps> = ({
  userRole,
  activeSection,
  selectedProject,
  notifications,
  notificationLastSeenAt,
  markingNotifications = false,
  onSelectNotification,
  onMarkAllNotificationsRead,
  onOpenMobileMenu,
  onNavigate,
  onPrimaryAction,
}) => {
  const canCreate =
    userRole === 'admin' ||
    (userRole === 'member' &&
      activeSection !== 'team' &&
      activeSection !== 'accounts');

  const primaryActionLabel =
    activeSection === 'projects' && !selectedProject
      ? 'Tạo dự án'
      : activeSection === 'team'
      ? 'Thêm nhân sự'
      : activeSection === 'catalog'
      ? 'Thêm mã việc'
      : 'Tạo công việc';

  return (
    <header className="sticky top-0 z-30 flex h-15 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 sm:px-6 lg:px-8 backdrop-blur-sm">
      {/* Left Zone: Mobile toggle + Breadcrumb */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="inline-flex items-center justify-center rounded-md p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
          aria-label="Mở thanh điều hướng"
        >
          <Menu className="h-5 w-5" />
        </button>

        <nav aria-label="Đường dẫn" className="flex min-w-0 items-center gap-1.5 text-sm">
          <button
            type="button"
            onClick={() => onNavigate('overview', null)}
            className="text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Công ty Hoàng Gia
          </button>
          <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />

          {activeSection === 'projects' && selectedProject ? (
            <>
              <button
                type="button"
                onClick={() => onNavigate('projects', null)}
                className="text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Dự án
              </button>
              <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
              <span className="truncate font-semibold text-slate-900 max-w-[200px] sm:max-w-[360px]">
                {selectedProject.name}
              </span>
            </>
          ) : (
            <span className="truncate font-semibold text-slate-900">
              {SECTION_LABELS[activeSection]}
            </span>
          )}
        </nav>
      </div>

      {/* Right Zone: Notification Bell + Primary CTA or Read-only status */}
      <div className="flex items-center gap-2.5 shrink-0">
        <NotificationBell
          notifications={notifications}
          lastSeenAt={notificationLastSeenAt}
          markingAll={markingNotifications}
          onSelectNotification={onSelectNotification}
          onMarkAllRead={onMarkAllNotificationsRead}
        />

        {activeSection !== 'accounts' && canCreate ? (
          <button
            type="button"
            onClick={onPrimaryAction}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">{primaryActionLabel}</span>
            <span className="sm:hidden">Thêm</span>
          </button>
        ) : userRole === 'viewer' ? (
          <span className="hidden sm:inline text-xs font-medium text-slate-500 whitespace-nowrap">
            Chế độ chỉ xem
          </span>
        ) : null}
      </div>
    </header>
  );
};
