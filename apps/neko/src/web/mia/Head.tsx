import { useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";
import { type ReactNode, type RefObject, useEffect, useRef } from "react";
import { BrandMark } from "../BrandMark.tsx";
import { IconChevronLeft } from "../icons.tsx";

/** The heads of Mia's screens: hers, and the one of her pages (Conversas, O que a Mia lembra). */

/** A step back in history, where the screen she was opened from waits; else to `to`. */
export const useBack = (to: "/" | "/mia" = "/") => {
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  const router = useRouter();
  return () => (canGoBack ? router.history.back() : void navigate({ to }));
};

const Back = ({ onBack }: { onBack: () => void }) => (
  <button
    type="button"
    className="soft round"
    onClick={onBack}
    aria-label="Voltar"
    aria-keyshortcuts="Escape"
    title="Voltar (Esc)"
  >
    <IconChevronLeft />
  </button>
);

export const MiaHead = ({
  title,
  role,
  children,
}: {
  title: RefObject<HTMLHeadingElement | null>;
  /** What she reads, only where it is known to be true (`MIA_ROLE`). */
  role?: string;
  children?: ReactNode;
}) => (
  <header className="mia-bar">
    <Back onBack={useBack()} />
    <span className="mia-avatar" aria-hidden="true">
      <BrandMark width={26} className="mia-mark" />
    </span>
    <div className="mia-name">
      <h1 ref={title} tabIndex={-1}>
        Mia
      </h1>
      {role && <p>{role}</p>}
    </div>
    {children}
  </header>
);

/** A page of hers: its name takes the focus as it opens. */
export const MiaPage = ({
  title,
  line,
  action,
  children,
}: {
  title: string;
  line?: string;
  action?: ReactNode;
  children: ReactNode;
}) => {
  const name = useRef<HTMLHeadingElement>(null);
  useEffect(() => name.current?.focus({ preventScroll: true }), []);
  return (
    <>
      <header className="mia-bar plain">
        <Back onBack={useBack("/mia")} />
        <h1 ref={name} tabIndex={-1}>
          {title}
        </h1>
        {action}
      </header>
      <div className="mia-body mia-pages">
        {line && <p className="muted mia-lead">{line}</p>}
        {children}
      </div>
    </>
  );
};
