// QNBS-v3: icon of a view from APP_SECTIONS (SSOT); the color says what the view is about, no tinted square (#1583)
import type { FC } from 'react';
import { APP_SECTIONS } from '../../constants/sections';
import type { View } from '../../types';
import { CustomIcon } from './Icon';

type SectionIconSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const SIZE_CLASSES: Record<SectionIconSize, string> = {
  xs: 'w-4 h-4',
  sm: 'w-5 h-5',
  md: 'w-6 h-6',
  lg: 'w-7 h-7',
  xl: 'w-8 h-8',
};

interface SectionIconProps {
  section: View;
  size?: SectionIconSize;
  className?: string;
}

export const SectionIcon: FC<SectionIconProps> = ({ section, size = 'md', className = '' }) => (
  <CustomIcon
    className={`${SIZE_CLASSES[size]} flex-shrink-0 ${APP_SECTIONS[section].tone} ${className}`}
    aria-hidden="true"
  >
    {APP_SECTIONS[section].icon}
  </CustomIcon>
);
SectionIcon.displayName = 'SectionIcon';
