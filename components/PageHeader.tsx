import type { ReactNode } from "react";

type PageHeaderProps = {
  title: string;
  description?: string;
  eyebrow?: string;
  aside?: ReactNode;
};

export default function PageHeader({
  title,
  description,
  eyebrow,
  aside,
}: PageHeaderProps) {
  return (
    <header className="page-heading">
      <div className="min-w-0">
        {eyebrow && <p className="page-eyebrow">{eyebrow}</p>}
        <h1 className="page-title">{title}</h1>
        {description && <p className="page-description">{description}</p>}
      </div>
      {aside && <div className="page-heading-aside">{aside}</div>}
    </header>
  );
}
