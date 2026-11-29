/**
 * Design-system barrel. Screens import UI from here:
 *
 *   import { Screen, AppText, Button, Card } from '@/design/components';
 *
 * Re-exporting from one module keeps the public surface of the design system
 * explicit — a new primitive must be added here to be used, which is a cheap
 * check that it is shared rather than screen-local.
 */

export { AppText, type AppTextProps, type TextTone, type TextAlign } from './AppText';
export { Screen, type ScreenProps } from './Screen';
export { Button, type ButtonProps, type ButtonVariant, type ButtonSize } from './Button';
export { Icon, Ionicons, type IconName, type IconProps } from './Icon';
export { TextField, type TextFieldProps } from './TextField';
export {
  Card,
  ListRow,
  Divider,
  SectionHeader,
  Badge,
  StatusDot,
  Kicker,
  type CardProps,
  type ListRowProps,
  type SectionHeaderProps,
  type BadgeProps,
  type BadgeTone,
} from './Surfaces';
export { Spinner, Skeleton, SkeletonList, type SkeletonProps } from './Feedback';
export { ProgressBar, type ProgressBarProps } from './Progress';
export { StateView, type StateViewProps, type StateKind } from './StateView';
export { ErrorBoundary, type ErrorBoundaryProps } from './ErrorBoundary';
export { AppHeader, type AppHeaderProps } from './AppHeader';
export { NotificationBellButton } from './NotificationBellButton';
export { InAppNotificationBanner } from './InAppNotificationBanner';
export { Avatar, initialsFor, type AvatarProps } from './Avatar';
export { ChipRow, type ChipOption, type ChipRowProps } from './ChipRow';
export { FeatureCard, type FeatureCardProps, type FeatureStatus } from './FeatureCard';