import { State, time, useData, type View } from "./data";
import { Grid, Act, confirm } from "./actions";
export function Coordination({ v }: { v: View }) {
  const { data, error } = useData("coordination", v.site, v.version);
  if (!data) return <State error={error} />;
  return (
    <div className="stack">
      <article className="card pad">
        <h2>Follow up on specialist referrals</h2>
        <p>
          Only consented outgoing transfers appear here. You can send one in-app
          reminder per referral to the referring clinician. Clinical details
          stay with the care team.
        </p>
      </article>
      <Grid
        title="Referral tracking"
        rows={data}
        empty="No consented transfers at this hospital."
        columns={{
          Reference: (r) => r.id,
          Destination: (r) => r.destination,
          Sent: (r) => time(r.sent),
          Status: (r) => r.state,
          Reminded: (r) => r.reminded && time(r.reminded),
        }}
        actions={(r) =>
          !r.reminded &&
          ["Offered", "Accepted", "Scheduled"].includes(r.state) && (
            <Act
              label="Remind clinician"
              v={v}
              path={"coordination/" + r.id}
              fields={[confirm]}
            />
          )
        }
      />
    </div>
  );
}
