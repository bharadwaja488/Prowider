"use client";
import { useState } from "react";
export default function RequestPage() {
  const [message, set] = useState("");
  return (
    <section className="form">
      <small>CUSTOMER ENQUIRY</small>
      <h1>Request a service</h1>
      <p>Demo only. Use fictional contact details. All fields are required.</p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = e.currentTarget;
          const data = Object.fromEntries(new FormData(f));
          set("Submitting…");
          try {
            const r = await fetch("/api/leads", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...data, service: Number(data.service) }),
            });
            if (r.ok) {
              f.reset();
              set(
                "Enquiry received. " +
                  ((await r.json()).result === "pending"
                    ? "Waiting for available providers."
                    : "Assigned to three providers."),
              );
            } else
              set(
                r.status === 409
                  ? "This mobile number already requested that service."
                  : r.status === 400
                    ? "Check your details and enter a valid Indian mobile number."
                    : "Service unavailable. Try again later.",
              );
          } catch {
            set("Connection lost. Check your network.");
          }
        }}
      >
        <label>
          Full name
          <input name="name" required maxLength={80} />
        </label>
        <div className="row">
          <label>
            Mobile number
            <input
              name="mobile"
              type="tel"
              placeholder="+91 98765 43210"
              required
              maxLength={22}
            />
          </label>
          <label>
            City
            <input name="city" required maxLength={80} />
          </label>
        </div>
        <label>
          Service
          <select name="service" defaultValue="" required>
            <option value="" disabled>
              Select a service
            </option>
            {[1, 2, 3].map((i) => (
              <option key={i} value={i}>
                Service {i}
              </option>
            ))}
          </select>
        </label>
        <label>
          Description
          <textarea
            required
            rows={4}
            name="description"
            placeholder="What do you need help with?"
            maxLength={500}
          />
        </label>
        <button disabled={message === "Submitting…"}>Submit enquiry</button>
        <output>{message}</output>
      </form>
    </section>
  );
}
