/**
 * The Platform tab: everything that is true of the whole console rather than of one product.
 *
 * The brief asked for the three agents, the eight business use cases and the six DFRA layers to be
 * demoted out of the main flow into one place at the bottom of the rail. This is that place: a chart
 * of what each layer holds, then the reference architecture component itself, unchanged, so the
 * agents and use cases keep their own evidence and citations instead of being re-stated by hand.
 */
import { useEffect, useState } from "react";
import { ReferenceArchitecture } from "../components/ReferenceArchitecture";
import { Chart } from "./chart";
import { barOption, useOption, type Palette } from "./chart";
import { Card, EmptyLane, Note } from "./ui";
import { num } from "./types";

interface Tile {
  n: string;
  count?: number;
}

interface Layer {
  n: string;
  p: string;
  name: string;
  have: string[];
  gap: string[];
}

interface Payload {
  generated: string;
  label: string;
  framework: string;
  rails: Record<string, { box: string; tiles: Tile[] }[]>;
  layers: Layer[];
  totals: Record<string, number>;
  warnings: string[];
}

const RAIL_NAMES: Record<string, string> = {
  src: "Source systems",
  ing: "Landing & contracts",
  ppl: "Accounting engine",
  cons: "Consumption",
};

export function PlatformTab({ palette }: { palette: Palette }) {
  const [data, setData] = useState<Payload | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void fetch("/api/gsib/reference-architecture")
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((body: Payload) => setData(body))
      .catch(() => setFailed(true));
  }, []);

  const railOption = useOption(
    () =>
      data
        ? barOption({
            palette,
            unit: "elements",
            categories: Object.entries(data.rails).map(([key]) => RAIL_NAMES[key] ?? key),
            series: [
              {
                name: "Elements the registry holds",
                values: Object.values(data.rails).map((boxes) => boxes.reduce((total, box) => total + box.tiles.length, 0)),
                colour: palette.accent,
              },
            ],
          })
        : {},
    [palette, data],
  );

  const layerOption = useOption(
    () =>
      data
        ? barOption({
            palette,
            unit: "statements",
            stack: true,
            categories: data.layers.map((layer) => `${layer.n} ${layer.name}`),
            series: [
              { name: "Present", values: data.layers.map((layer) => layer.have.length), colour: palette.ok },
              { name: "Gap", values: data.layers.map((layer) => layer.gap.length), colour: palette.warn },
            ],
          })
        : {},
    [palette, data],
  );

  if (failed) {
    return (
      <EmptyLane
        what="The reference architecture could not be read"
        reason="The registry behind the six layers did not answer, so this tab shows nothing rather than a shape without its numbers. The rest of the screen reads from a different endpoint and is unaffected."
      />
    );
  }

  return (
    <div className="pa-tab">
      <Card
        title="What the platform holds, layer by layer"
        hint={data ? `${data.framework} · generated ${data.generated} · ${num(data.totals.events ?? 0)} events, ${num(data.totals.rules ?? 0)} rules` : "reading the registry"}
      >
        {!data ? (
          <p className="pa-skeleton">Reading the reference architecture…</p>
        ) : (
          <div className="pa-row">
            <Chart option={railOption} height={190} ariaLabel="Elements held per rail" />
            <Chart option={layerOption} height={190} ariaLabel="Each layer's present and missing statements" />
          </div>
        )}
        <Note>
          The green bars are what the layer actually holds; the amber ones are the gaps the layer states about itself. They are counted from the
          registry's own words, not assessed here.
        </Note>
      </Card>

      <details className="pa-details">
        <summary>The six layers, the three agents and the eight use cases — the full reference architecture, with the file each element cites</summary>
        <ReferenceArchitecture />
      </details>

      {data && data.warnings.length > 0 && (
        <Note>
          The registry raises {data.warnings.length} warning{data.warnings.length === 1 ? "" : "s"} about itself: {data.warnings.slice(0, 2).join("; ")}
          {data.warnings.length > 2 ? `, and ${data.warnings.length - 2} more.` : "."}
        </Note>
      )}
    </div>
  );
}
