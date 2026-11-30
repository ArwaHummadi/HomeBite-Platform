// 24x24 stroke icons of the D3 interface. <Icon name="cal" />
import { ICON_PATHS, type IconName } from "./icon-paths";

export type { IconName };

export function Icon({ name, size, className = "i", title }: { name: IconName | string; size?: number; className?: string; title?: string }) {
  const d = ICON_PATHS[name as IconName] ?? ICON_PATHS.info;
  const style = size ? { width: size, height: size } : undefined;
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden={title ? undefined : true} role={title ? "img" : undefined} style={style} dangerouslySetInnerHTML={{ __html: (title ? `<title>${title}</title>` : "") + d }} />
  );
}
