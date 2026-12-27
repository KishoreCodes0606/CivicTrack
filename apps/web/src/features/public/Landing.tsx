import { BellRing, Camera, Check, Gauge, MapPin, ShieldCheck, Smartphone, Star } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useDb } from '../../app/store';
import { MapView } from '../../components/shared/MapView';
import { Card } from '../../components/ui/Card';
import { Stats } from '../../components/ui/Parts';
import { isOpen, publicView } from '../../domain/rules';
import { cn } from '../../lib/cn';

const steps = [
  ['Reported', 'Photo and pin sent from the street'], ['Reviewed', 'Department officer accepts it'], ['Assigned', 'A field worker gets the task'],
  ['Fixed', 'After-repair photo uploaded'], ['Closed', 'You confirm and rate the work'],
] as const;

/** The hero: one illustrative complaint moving through the whole cycle. */
const Ticket = () => {
  const reduced = useReducedMotion();
  const [step, setStep] = useState(reduced ? 4 : 0);
  useEffect(() => {
    if (reduced) return;
    const timer = setInterval(() => setStep((s) => (s + 1) % steps.length), 1900);
    return () => clearInterval(timer);
  }, [reduced]);
  return (
    <motion.figure initial={{ opacity: 0, y: 40, rotate: 3 }} animate={{ opacity: 1, y: 0, rotate: 1.5 }} transition={{ type: 'spring', delay: 0.2 }}
      className="rounded-panel bg-surface p-5 text-ink shadow-2xl">
      <figcaption className="mb-4 flex items-start justify-between gap-3 border-b border-dashed border-line pb-3">
        <span><strong className="block">Streetlight out near the school</strong><span className="text-sm text-muted">Illustrative example</span></span>
        <MapPin aria-hidden className="size-5 text-danger-700" />
      </figcaption>
      <ol className="flex flex-col gap-3">
        {steps.map(([name, detail], i) => (
          <li key={name} className={cn('flex items-center gap-3 transition-opacity duration-500', i > step && 'opacity-35')}>
            <span className={cn('grid size-7 shrink-0 place-items-center rounded-full border-2 transition-colors duration-500', i <= step ? 'border-teal-600 bg-teal-600 text-white' : 'border-line')}>
              <AnimatePresence>{i <= step && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }}><Check aria-hidden className="size-4" /></motion.span>}</AnimatePresence>
            </span>
            <span><span className="block text-sm font-semibold">{name}</span><span className="block text-sm text-muted">{detail}</span></span>
          </li>
        ))}
      </ol>
    </motion.figure>
  );
};

const features = [
  [Camera, 'Report with a photo', 'Describe the problem, drop a pin and attach up to five photos.'],
  [BellRing, 'Hear every update', 'You are told when it is accepted, assigned, started and fixed.'],
  [Gauge, 'Deadlines that bite', 'Each priority has a time limit. Late work is escalated.'],
  [ShieldCheck, 'Private by design', 'Public pages never show your name, address or photos.'],
  [Smartphone, 'Built for the street', 'Citizens and field staff can work from a phone.'],
  [Star, 'You judge the result', 'Rate the repair, or reopen it within seven days.'],
] as const;

export const Landing = () => {
  const db = useDb();
  const resolved = db.complaints.filter((c) => c.status === 'resolved' || c.status === 'closed').length;
  return (
    <>
      <section className="bg-civic-900 text-white">
        <div className="street-grid">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 md:grid-cols-[1.2fr_1fr] md:py-24">
            <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
              <p className="font-display text-4xl font-bold leading-[1.05] tracking-tight sm:text-6xl" role="heading" aria-level={1}>Report it. Then watch it get fixed.</p>
              <p className="mt-5 max-w-lg text-lg text-civic-100">Potholes, leaks, garbage and dark streets, followed from your report to the repair.</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link to="/citizen/report" className="flex min-h-12 items-center rounded-control bg-signal px-6 font-semibold text-civic-900 transition-transform hover:-translate-y-0.5">Report an issue</Link>
                <Link to="/track" className="flex min-h-12 items-center rounded-control border border-white/40 px-6 font-semibold hover:bg-white/10">Track a complaint</Link>
              </div>
            </motion.div>
            <Ticket />
          </div>
        </div>
      </section>
      <div className="mx-auto max-w-6xl px-4 py-14">
        <h2 className="mb-1">The demo city today</h2>
        <p className="mb-5 text-muted">Counted from the sample complaints in this prototype.</p>
        <Stats items={[
          { label: 'Complaints reported', value: db.complaints.length, icon: MapPin, to: '/explore' },
          { label: 'Still being worked on', value: db.complaints.filter(isOpen).length, icon: Gauge },
          { label: 'Resolved', value: resolved, icon: Check },
          { label: 'Departments', value: db.departments.filter((d) => d.active).length, icon: ShieldCheck },
        ]} />
        <MapView pins={db.complaints.filter((c) => c.status !== 'rejected').map((c) => publicView(db, c))} />
        <h2 className="mb-5 mt-14">What you can do with it</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map(([Icon, title, text], i) => (
            <motion.div key={title} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: (i % 3) * 0.08 }}>
              <Card className="h-full"><Icon aria-hidden className="size-6 text-teal-600" /><h3 className="mt-3">{title}</h3><p className="mt-1 text-sm text-muted">{text}</p></Card>
            </motion.div>
          ))}
        </div>
      </div>
    </>
  );
};
