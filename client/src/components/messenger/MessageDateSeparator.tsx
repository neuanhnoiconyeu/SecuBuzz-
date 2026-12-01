import type { MessageCalendarDate } from '@/messaging/messageCalendarDate';
import styles from './MessageDateSeparator.module.css';

export function MessageDateSeparator({ date, as: Tag = 'div' }: { date: MessageCalendarDate; as?: 'div' | 'li' }) {
  return <Tag className={styles.separator} role="separator" aria-label={date.label}>
    <time dateTime={date.key}>{date.label}</time>
  </Tag>;
}
