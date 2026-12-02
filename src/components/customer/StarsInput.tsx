"use client";
// Big tappable stars of the rating screen (D3 4-8, .stars.lg) writing a hidden input for the form.
import { useState } from "react";
import { Icon } from "@/components/icons";

export default function StarsInput({ name, initial = 0, required = false }: { name: string; initial?: number; required?: boolean }) {
  const [value, setValue] = useState(initial);
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="center" style={{ margin: "12px 0 10px" }}>
      <span className="stars lg" role="radiogroup">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={String(n)}
            onMouseEnter={() => setHover(n)}
            onMouseLeave={() => setHover(0)}
            onClick={() => setValue(n)}
            style={{ background: "none", border: 0, padding: 0, cursor: "pointer", color: n <= shown ? "#E2A93B" : "#D5DAD4", display: "inline-flex" }}
          >
            <Icon name="star" />
          </button>
        ))}
      </span>
      <input type="hidden" name={name} value={value || ""} required={required} />
    </div>
  );
}
