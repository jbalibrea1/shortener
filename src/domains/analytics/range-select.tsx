import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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

export function RangeSelect({ value, onChange }: RangeSelectProps) {
  return (
    <div className="flex items-center gap-2">
      <Label htmlFor="analytics-range" className="sr-only">
        Periodo
      </Label>
      <Select
        value={String(value)}
        onValueChange={(next) => {
          const days = Number(next);
          if (isRangeDays(days)) onChange(days);
        }}
      >
        <SelectTrigger id="analytics-range" className="w-44">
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
    </div>
  );
}
