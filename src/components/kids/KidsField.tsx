// The one quiet switch for a vendor: what their table says to families. Part of the booth details, works without JavaScript.
import { Input, Select } from "@/components/ui";
import { KIDS_LINES, MAX_KIDS_LINE, NO_KIDS } from "@/lib/kids/types";

export function KidsField({ said, hunts }: { said: string; /** Null: fewer than three. */ hunts: number | null }) {
  const own = Boolean(said) && said !== NO_KIDS && !(KIDS_LINES as readonly string[]).includes(said);
  return (
    <div className="space-y-3 has-[option[value=own]:checked]:[&>[data-own]]:block">
      <Select
        label="For kids" name="kids" key={`k-${said}`} defaultValue={own ? "own" : said}
        hint={hunts ? `${hunts} kids’ hunts led past your table.` : "Families on a kids’ hunt are sent to tables that say something here."}
        options={[
          { value: "", label: "Say nothing" }, ...KIDS_LINES.map((l) => ({ value: l, label: l })),
          { value: "own", label: "Something else…" }, { value: NO_KIDS, label: "Leave my table out of kids’ hunts" },
        ]}
      />
      <div data-own className="hidden">
        <Input label="In your words" name="kids_own" key={`o-${said}`} defaultValue={own ? said : ""} maxLength={MAX_KIDS_LINE} autoComplete="off" hint="One short line, no prices." />
      </div>
    </div>
  );
}
