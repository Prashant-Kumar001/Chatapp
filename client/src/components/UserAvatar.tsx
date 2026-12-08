import { Users } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { previewUrl } from "@/lib/upload";
import { cn, colorFor, initials } from "@/lib/utils";

interface Props {
  id: string;
  name: string;
  group?: boolean;
  online?: boolean;
  /** Profile photo; falls back to coloured initials when missing or broken. */
  src?: string | null;
  className?: string;
}

export function UserAvatar({ id, name, group, online, src, className }: Props) {
  return (
    <div className="relative shrink-0">
      <Avatar className={className}>
        {!group && src && <AvatarImage src={previewUrl(src, 160)} alt="" />}
        <AvatarFallback
          className={cn(
            "text-sm font-semibold",
            group && "bg-accent text-accent-foreground",
          )}
          style={
            group
              ? undefined
              : { backgroundColor: colorFor(id), color: "white" }
          }
        >
          {group ? <Users className="h-[45%] w-[45%]" /> : initials(name)}
        </AvatarFallback>
      </Avatar>
      {online && (
        <span
          aria-label="Online"
          className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-background bg-emerald-500"
        />
      )}
    </div>
  );
}
