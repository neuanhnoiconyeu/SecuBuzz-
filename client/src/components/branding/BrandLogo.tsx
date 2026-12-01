import { BRAND_NAME } from './brandConstants';
import { SecuBuzzLogo, type SecuBuzzLogoSize, type SecuBuzzLogoVariant } from './SecuBuzzLogo';

export type BrandLogoVariant = SecuBuzzLogoVariant;
export type BrandLogoSize = SecuBuzzLogoSize;

export interface BrandLogoProps {
  variant?: BrandLogoVariant;
  size?: BrandLogoSize;
  label?: string;
  decorative?: boolean;
  className?: string;
}

/** SecuBuzz brand lockup: Spectral Messenger mark + Bungee SECUBUZZ wordmark. */
export function BrandLogo({
  className = '',
  decorative = false,
  label = BRAND_NAME,
  size = 'md',
  variant = 'full',
}: BrandLogoProps) {
  return (
    <span
      className={`brand-logo brand-logo--${variant} brand-logo--${size} ${className}`.trim()}
      aria-hidden={decorative || undefined}
    >
      <SecuBuzzLogo variant={variant} size={size} label={label} decorative={decorative} />
    </span>
  );
}
