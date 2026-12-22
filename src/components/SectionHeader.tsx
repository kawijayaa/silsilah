/** Title, one-line description and primary actions at the top of a management subpage. */
export default function SectionHeader({
  title,
  description,
  children,
}: {
  /** Leave out when the page header already shows it. */
  title?: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="section-header">
      <div>
        {title && <h2>{title}</h2>}
        {description && <p>{description}</p>}
      </div>
      {children && <div className="section-header-actions">{children}</div>}
    </header>
  );
}
