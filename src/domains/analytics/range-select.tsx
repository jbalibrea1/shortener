import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  isRangeDays,
  RANGE_DAYS,
  RANGE_LABELS,
  type RangeDays,
} from '@/domains/analytics/analytics-range';

type RangeSelectProps = {
  value: RangeDays;
  onChange: (value: RangeDays) => void;
};

function toRange(next: string): RangeDays | null {
  const days = Number(next);
  return isRangeDays(days) ? days : null;
}

/** Period picker: segmented control on wide screens, a native-feeling select on phones. */
export function RangeSelect({ value, onChange }: RangeSelectProps) {
  const select = (next: string) => {
    // A single ToggleGroup emits '' when the active item is clicked again: keep the current range.
    const days = toRange(next);
    if (days !== null) onChange(days);
  };

  return (
    <>
      <ToggleGroup
        type="single"
        variant="outline"
        spacing={0}
        value={String(value)}
        onValueChange={select}
        aria-label="Periodo"
        className="hidden bg-background md:flex"
      >
        {RANGE_DAYS.map((option) => (
          <ToggleGroupItem
            key={option}
            value={String(option)}
            className="px-3 text-muted-foreground data-[state=on]:text-foreground"
          >
            {RANGE_LABELS[option]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Select value={String(value)} onValueChange={select}>
        <SelectTrigger aria-label="Periodo" className="w-full bg-background sm:w-44 md:hidden">
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end">
          {RANGE_DAYS.map((option) => (
            <SelectItem key={option} value={String(option)}>
              {RANGE_LABELS[option]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
