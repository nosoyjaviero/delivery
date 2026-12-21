// Interfaces and Types
import { ActionMenu } from '@/lib/ui/screen-components/protected/super-admin/users/view/main/ActionMenu';
import { IUserResponse } from '@/lib/utils/interfaces/users.interface';

// Icons
import { faUser } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useTranslations } from 'next-intl';
import { parseUserDate } from '@/lib/utils/methods/user-date';

export const USERS_TABLE_COLUMNS = (openMenuId?: string | null, setOpenMenuId?: (id: string | null) => void) => {
  // Hooks
  const t = useTranslations();
  return [
    { headerName: t('user_id'), propertyName: '_id' },
    {

      headerName: t('Name'),
      propertyName: 'name',
      body: (user: IUserResponse) => {
        return (
          <div className="flex items-center gap-2">
            <div className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-300">
              <FontAwesomeIcon icon={faUser} className="h-4 w-4" />
            </div>
            <span>{user.name}</span>
          </div>
        );
      },
    },
    { headerName: t('Email'), propertyName: 'email' },
    { headerName: t('Phone'), propertyName: 'phone' },

    {
      headerName: t('registration_method'),
      propertyName: 'userType',
      body: (user: IUserResponse) => {
        const userType = user.userType?.toLowerCase();
        const formattedUserType = {
          google: 'Google',
          apple: 'Apple',
          default: 'Manual'
        }[userType ?? ''] ?? '—';
        return <div className="flex items-center gap-2">{formattedUserType}</div>;
      },
    },
    {
      headerName: t('account_status'),
      propertyName: 'status',
      body: (user: IUserResponse) => {
        const status = user.status?.toLowerCase();
        const formattedStatus = {
          active: t('UserActiveStatus'),
          inactive: t('UserInactiveStatus'),
          blocked: 'Blocked',
          deactivate: 'Deactivated'
        }[status ?? ''] ?? '—';
        return <div className="flex items-center gap-2">{formattedStatus}</div>;
      },
    },
    {
      headerName: t('last_login'), propertyName: 'lastLogin',
      body: (user: IUserResponse) => {
        const date = parseUserDate(user.lastLogin);
        if (!date) return <div className="text-gray-400">—</div>;

        // Format date and time
        const formattedDate = date.toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        });

        const formattedTime = date.toLocaleTimeString('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
        });

        return (
          <div className="flex items-center flex-shrink-0 gap-1 text-sm">
            {formattedDate} : {formattedTime}
          </div>
        );
      },

    },
    {
      headerName: t('Created At'),
      propertyName: 'createdAt',
      body: (user: IUserResponse) => {
        const formattedDate = parseUserDate(user.createdAt)?.toLocaleDateString('en-GB') ?? '—';
        return <div className="flex items-center gap-2">{formattedDate}</div>;
      },
    },
    {
      headerName: t('Actions'),
      propertyName: '_id',
      body: (rowData: IUserResponse) => <ActionMenu rowData={rowData} openMenuId={openMenuId} setOpenMenuId={setOpenMenuId} />,
      style: { width: '60px', textAlign: 'right', paddingRight: '12px' },
      headerStyle: { textAlign: 'right', paddingRight: '12px' },
    }

  ];
};
