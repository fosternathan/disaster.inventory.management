import { useNavigate } from 'react-router-dom';
import { Link } from '@fluentui/react-components';

interface EntityLinkProps {
  to: string;
  /** Record id to auto-open for editing when the target list page loads. */
  editId?: number;
  search?: string;
  /** Name of the page this link lives on, shown in the target page's breadcrumb. */
  fromLabel: string;
  children: React.ReactNode;
}

/** A grid-cell link that navigates to a related entity's screen and opens that record for editing. */
export function EntityLink({ to, editId, search, fromLabel, children }: EntityLinkProps) {
  const navigate = useNavigate();

  if (!children) return <>—</>;

  return (
    <Link
      onClick={(e) => {
        e.stopPropagation();
        navigate(to, { state: { editId, fromLabel, search } });
      }}
    >
      {children}
    </Link>
  );
}
