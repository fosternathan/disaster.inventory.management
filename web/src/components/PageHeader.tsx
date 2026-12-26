import type { ReactElement, ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Breadcrumb,
  BreadcrumbButton,
  BreadcrumbDivider,
  BreadcrumbItem,
  Title3,
  makeStyles,
} from '@fluentui/react-components';
import { usePageTitle } from '../app/brandingStore';

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    marginBottom: '16px',
  },
  titleRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '8px',
  },
  // Several actions sit together at the right, not spread across the header.
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
  },
  titleGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
  },
  icon: {
    display: 'flex',
    fontSize: '28px',
  },
});

interface PageHeaderProps {
  title: string;
  /** What the breadcrumb's current item says, when it should differ from the title (e.g. "Power BI" on a report's Power BI view). */
  breadcrumbLabel?: string;
  icon?: ReactElement;
  actions?: ReactNode;
}

/**
 * Only shows a breadcrumb back to where the user came from when they
 * arrived via an in-app link that set `fromLabel` in router state (e.g. a
 * grid cross-link or a Home KPI tile) — not on every normal sidebar nav.
 */
export function PageHeader({ title, breadcrumbLabel, icon, actions }: PageHeaderProps) {
  const styles = useStyles();
  const heading = usePageTitle(title);
  const navigate = useNavigate();
  const location = useLocation();
  const fromLabel = (location.state as { fromLabel?: string } | null)?.fromLabel;

  return (
    <div className={styles.root}>
      {fromLabel && (
        <Breadcrumb size="small">
          <BreadcrumbItem>
            <BreadcrumbButton onClick={() => navigate(-1)}>{fromLabel}</BreadcrumbButton>
          </BreadcrumbItem>
          <BreadcrumbDivider />
          <BreadcrumbItem>
            <BreadcrumbButton current>{breadcrumbLabel ?? heading}</BreadcrumbButton>
          </BreadcrumbItem>
        </Breadcrumb>
      )}
      <div className={styles.titleRow}>
        <div className={styles.titleGroup}>
          {icon && <span className={styles.icon}>{icon}</span>}
          <Title3>{heading}</Title3>
        </div>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
    </div>
  );
}
