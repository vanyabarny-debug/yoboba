import type { Metadata } from 'next';
import { BRAND_NAME } from '@/lib/brand';
import InstallAppGuide from '@/components/install-app-guide';

export const metadata: Metadata = {
  title: `установить приложение — ${BRAND_NAME}`,
  description: `как установить ${BRAND_NAME} на экран телефона iPhone или Android`,
};

export default function InstallPage() {
  return <InstallAppGuide />;
}
