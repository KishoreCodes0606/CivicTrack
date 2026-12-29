import { feedbackSchema, reopenSchema, type ComplaintRecord, type Rating } from '@civictrack/shared';
import { Star } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Textarea } from '../../components/ui/Field';
import { PageHeader, Stars } from '../../components/ui/Parts';
import { Spinner } from '../../components/ui/Spinner';
import { date } from '../../lib/format';
import { FormError } from '../account/Frame';
import { useGetMyFeedbackQuery, useRateMutation, useReopenMutation } from './api';

export const Ratings = ({ ratings }: { ratings: Rating[] }) => (
  <ul className="flex flex-col gap-2">{ratings.map((r) => (
    <li key={r.at}><Stars value={r.rating} />{r.comment && <p className="text-sm">{r.comment}</p>}<p className="text-xs text-muted">{date(r.at)}</p></li>
  ))}</ul>
);

/** What the owner can do once their complaint is resolved. */
export const FollowUpPanel = ({ complaint }: { complaint: ComplaintRecord }) => {
  const followUp = complaint.followUp;
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [reason, setReason] = useState('');
  const [reopening, setReopening] = useState(false);
  const [problem, setProblem] = useState('');
  const [rate, rated] = useRateMutation();
  const [reopen, reopened] = useReopenMutation();
  if (!followUp || (!followUp.canRate && !followUp.canReopen && followUp.ratings.length === 0)) return null;

  const sendRating = () => {
    const checked = feedbackSchema.safeParse({ rating, ...(comment.trim() && { comment }) });
    setProblem(checked.success ? '' : checked.error.issues[0]!.message);
    if (checked.success) void rate({ id: complaint.id, body: checked.data });
  };
  const sendReopen = async () => {
    const checked = reopenSchema.safeParse({ reason });
    setProblem(checked.success ? '' : checked.error.issues[0]!.message);
    if (!checked.success) return;
    const result = await reopen({ id: complaint.id, body: checked.data });
    if (!result.error) { setReopening(false); setReason(''); }
  };

  return (
    <Card className="mb-4 flex flex-col gap-3">
      <h2>Was it fixed?</h2>
      {followUp.ratings.length > 0 && <Ratings ratings={followUp.ratings} />}
      {followUp.canRate && !reopening && (
        <>
          <Stars value={rating} onChange={setRating} />
          <Textarea label="Comment (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />
          <Button loading={rated.isLoading} onClick={sendRating}>Send rating</Button>
        </>
      )}
      {followUp.canReopen && !reopening && (
        <Button variant="secondary" onClick={() => { setProblem(''); setReopening(true); }}>Reopen: it is not fixed</Button>
      )}
      {reopening && (
        <>
          <Textarea label="What is still wrong?" value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button loading={reopened.isLoading} onClick={sendReopen}>Reopen complaint</Button>
          <Button variant="secondary" onClick={() => { setProblem(''); setReopening(false); }}>Cancel</Button>
        </>
      )}
      {followUp.reopenUntil && <p className="text-xs text-muted">You can reopen it until {date(followUp.reopenUntil)}.</p>}
      {problem && <p role="alert" className="text-sm text-danger-700">{problem}</p>}
      <FormError error={rated.error ?? reopened.error} />
    </Card>
  );
};

export const MyFeedbackPage = () => {
  const { data, error } = useGetMyFeedbackQuery();
  return (
    <>
      <PageHeader title="Feedback history" />
      <FormError error={error} />
      {!data ? !error && <Spinner /> : data.length === 0 ? <EmptyState icon={Star} title="No feedback yet" description="Rate a complaint once it is resolved." /> : (
        <ul className="flex flex-col gap-3">{data.map((f) => (
          <li key={`${f.complaintId}-${f.at}`}><Card><Link className="link" to={`/my/complaints/${f.complaintId}`}>{f.title}</Link><Ratings ratings={[f]} /></Card></li>
        ))}</ul>
      )}
    </>
  );
};
