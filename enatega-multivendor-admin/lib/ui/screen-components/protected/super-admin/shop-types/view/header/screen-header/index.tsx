//Components
import HeaderText from '@/lib/ui/useable-components/header-text';
import TextIconClickable from '@/lib/ui/useable-components/text-icon-clickable';

//Interfaces
import { IShopTypesScreenHeaderProps } from '@/lib/utils/interfaces';

//Icons
import { faAdd } from '@fortawesome/free-solid-svg-icons';
import { useTranslations } from 'next-intl';

export default function ShopTypeScreenHeader({
  handleButtonClick,
}: IShopTypesScreenHeaderProps) {
  // Hooks
  const t = useTranslations();
  return (
    <div className="sticky top-0 z-10 w-full flex-shrink-0 bg-white dark:bg-dark-950 p-3 shadow-sm">
      <div className="flex w-full justify-between">
        <HeaderText text={t('ShopType')} />
        <div className="flex items-center gap-3">
          <a href="/visual-editor" className="rounded border border-gray-300 px-4 py-2 text-sm">
            {t('VisualEditor.openEditor')} ↗
          </a>
          <TextIconClickable
            className="rounded border-gray-300 border dark:border-dark-600 bg-black text-white sm:w-auto"
            icon={faAdd}
            iconStyles={{ color: 'white' }}
            onClick={handleButtonClick}
            title={t('AddShopType')}
          />
        </div>
      </div>
    </div>
  );
}
