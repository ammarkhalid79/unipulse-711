import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  getReadableErrorMessage,
  handleFirestoreError,
  OperationType,
} from '../../../shared/firebase';
import { karachiInputToUtcDate } from '../../../shared/utils';
import type {
  PollDocument,
  PollOption,
  PollVoteDocument,
  SocietyDocument,
  UserDirectoryDocument,
  UserDocument,
} from '../../../shared/types';
import type {
  CastVoteInput,
  CreatePollInput,
  EffectivePollState,
  PollComputedSummary,
  PollOptionResult,
} from '../types';

const POLLS_COLLECTION = 'polls';
const VOTES_SUBCOLLECTION = 'votes';
const SOCIETIES_COLLECTION = 'societies';
const NOTIFICATIONS_COLLECTION = 'notifications';
const USER_DIRECTORY_COLLECTION = 'userDirectory';
const USERS_COLLECTION = 'users';
const AUDIT_LOGS_COLLECTION = 'auditLogs';

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const BATCH_CHUNK_SIZE = 400;

async function logPollAudit(actorUid: string, action: string, target: string): Promise<void> {
  try {
    await addDoc(collection(db, AUDIT_LOGS_COLLECTION), {
      actorUid,
      action: action.slice(0, 100),
      target: target.slice(0, 200),
      timestamp: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Poll audit log skipped:', err);
  }
}

export function getEffectivePollState(poll: PollDocument, nowMs = Date.now()): EffectivePollState {
  if (poll.status === 'closed') return 'closed';
  const startMs = poll.startAt?.toMillis?.() ?? 0;
  const closeMs = poll.closeAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
  if (nowMs >= closeMs) return 'closed';
  if (nowMs < startMs) return 'scheduled';
  return 'open';
}

export function isUserEligibleForPoll(poll: PollDocument, user: UserDocument): boolean {
  const elig = poll.eligibility;
  if (!elig || elig.mode === 'all') return true;
  if (elig.mode === 'departments') {
    return elig.departments.includes(user.department);
  }
  if (elig.mode === 'semesters') {
    return elig.semesters.includes(user.semester);
  }
  if (elig.mode === 'society') {
    return Boolean(elig.societyId && user.societyIds.includes(elig.societyId));
  }
  return false;
}

export function canUserManagePoll(poll: PollDocument, user: UserDocument): boolean {
  if (user.role === 'admin' || user.role === 'advisor') return true;
  if (poll.createdBy === user.uid) return true;
  if (user.role === 'organizer' && poll.societyId && user.societyIds.includes(poll.societyId)) {
    return true;
  }
  return false;
}

export function computePollSummary(
  poll: PollDocument,
  user: UserDocument,
  nowMs = Date.now()
): PollComputedSummary {
  const effectiveState = getEffectivePollState(poll, nowMs);
  const isManager = canUserManagePoll(poll, user);
  const canViewResults =
    isManager || effectiveState === 'closed' || poll.resultsVisibility === 'live';

  const canVoteNow = effectiveState === 'open' && isUserEligibleForPoll(poll, user);

  const counts = poll.optionCounts ?? {};
  const computedTotal = poll.options.reduce(
    (sum, opt) => sum + Math.max(0, counts[opt.id] ?? 0),
    0
  );
  const totalVotes = Math.max(computedTotal, poll.totalVotes ?? 0);

  let maxVotes = 0;
  for (const opt of poll.options) {
    const c = Math.max(0, counts[opt.id] ?? 0);
    if (c > maxVotes) maxVotes = c;
  }

  const topOptionsCount =
    maxVotes > 0
      ? poll.options.filter((opt) => Math.max(0, counts[opt.id] ?? 0) === maxVotes).length
      : 0;
  const hasTie = topOptionsCount > 1;

  const results: PollOptionResult[] = poll.options.map((opt) => {
    const votes = Math.max(0, counts[opt.id] ?? 0);
    const percentage = totalVotes > 0 ? Math.round((votes / totalVotes) * 1000) / 10 : 0;
    return {
      optionId: opt.id,
      title: opt.title,
      description: opt.description ?? '',
      votes,
      percentage,
      isWinner: maxVotes > 0 && votes === maxVotes,
    };
  });

  const winningOption =
    maxVotes > 0 ? results.find((item) => item.isWinner) ?? null : null;

  return {
    effectiveState,
    canVoteNow,
    canViewResults,
    totalVotes,
    results,
    winningOption,
    hasTie,
  };
}

export function formatPollEligibilityLabel(
  poll: PollDocument,
  societyMap: Map<string, SocietyDocument>
): string {
  const elig = poll.eligibility;
  if (!elig || elig.mode === 'all') return 'All Campus Students & Staff';
  if (elig.mode === 'departments') {
    return elig.departments.length > 0
      ? `Departments: ${elig.departments.join(', ')}`
      : 'Selected Departments';
  }
  if (elig.mode === 'semesters') {
    return elig.semesters.length > 0
      ? `Semesters: ${elig.semesters.map((s) => `Sem ${s}`).join(', ')}`
      : 'Selected Semesters';
  }
  if (elig.mode === 'society') {
    const socName = elig.societyId ? societyMap.get(elig.societyId)?.name ?? elig.societyId : 'Society';
    return `${socName} Members`;
  }
  return 'Restricted Eligibility';
}

export async function listPollSocieties(): Promise<SocietyDocument[]> {
  try {
    const snap = await getDocs(collection(db, SOCIETIES_COLLECTION));
    return snap.docs
      .map((d) => ({ ...(d.data() as Omit<SocietyDocument, 'id'>), id: d.id }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, SOCIETIES_COLLECTION);
  }
}

/**
 * Automatically transitions expired open polls to 'closed' in Firestore on page load.
 */
export async function syncExpiredPolls(polls: PollDocument[]): Promise<void> {
  const nowMs = Date.now();
  const expired = polls.filter((p) => {
    if (p.status !== 'open') return false;
    const closeMs = p.closeAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
    return nowMs >= closeMs;
  });

  if (expired.length === 0) return;

  await Promise.all(
    expired.map(async (poll) => {
      try {
        await updateDoc(doc(db, POLLS_COLLECTION, poll.id), {
          status: 'closed',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn(`Auto-close skipped for poll ${poll.id}:`, err);
      }
    })
  );
}

/**
 * Subscribes in real time to all campus polls, sorted newest first.
 */
export function subscribeToPolls(
  onData: (polls: PollDocument[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const pollsQuery = query(
    collection(db, POLLS_COLLECTION),
    where('status', 'in', ['open', 'closed'])
  );

  return onSnapshot(
    pollsQuery,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => ({ ...(d.data() as Omit<PollDocument, 'id'>), id: d.id }))
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(list);
      void syncExpiredPolls(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, POLLS_COLLECTION);
      } catch (wrapped) {
        onError(new Error(getReadableErrorMessage(wrapped, 'Failed to load campus polls.')));
      }
    }
  );
}

/**
 * Subscribes to a single poll document.
 */
export function subscribeToPollById(
  pollId: string,
  onData: (poll: PollDocument | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `${POLLS_COLLECTION}/${pollId}`;
  return onSnapshot(
    doc(db, POLLS_COLLECTION, pollId),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      const poll = { ...(snapshot.data() as Omit<PollDocument, 'id'>), id: snapshot.id };
      onData(poll);
      void syncExpiredPolls([poll]);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(new Error(getReadableErrorMessage(wrapped, 'Failed to load poll details.')));
      }
    }
  );
}

/**
 * Subscribes to the signed-in user's own vote document for a poll (`polls/{pollId}/votes/{uid}`).
 */
export function subscribeToMyVote(
  pollId: string,
  uid: string,
  onData: (vote: PollVoteDocument | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `${POLLS_COLLECTION}/${pollId}/${VOTES_SUBCOLLECTION}/${uid}`;
  return onSnapshot(
    doc(db, POLLS_COLLECTION, pollId, VOTES_SUBCOLLECTION, uid),
    (snapshot) => {
      onData(snapshot.exists() ? (snapshot.data() as PollVoteDocument) : null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(new Error(getReadableErrorMessage(wrapped, 'Failed to load your vote.')));
      }
    }
  );
}

/**
 * Admin-only subscription to all individual votes on a poll.
 */
export function subscribeToPollAllVotes(
  pollId: string,
  onData: (votes: PollVoteDocument[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `${POLLS_COLLECTION}/${pollId}/${VOTES_SUBCOLLECTION}`;
  return onSnapshot(
    collection(db, POLLS_COLLECTION, pollId, VOTES_SUBCOLLECTION),
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => d.data() as PollVoteDocument)
        .sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(new Error(getReadableErrorMessage(wrapped, 'Failed to load individual votes.')));
      }
    }
  );
}

/**
 * Fetches the current user's votes across a list of poll IDs using direct doc lookups (`votes/{uid}`).
 */
export async function fetchMyVotesForPolls(
  pollIds: string[],
  uid: string
): Promise<Map<string, PollVoteDocument>> {
  const voteMap = new Map<string, PollVoteDocument>();
  if (!uid || pollIds.length === 0) return voteMap;

  await Promise.all(
    pollIds.map(async (pollId) => {
      try {
        const snap = await getDoc(doc(db, POLLS_COLLECTION, pollId, VOTES_SUBCOLLECTION, uid));
        if (snap.exists()) {
          voteMap.set(pollId, snap.data() as PollVoteDocument);
        }
      } catch {
        // Ignore single poll lookup failure cleanly
      }
    })
  );

  return voteMap;
}

/**
 * Fans out "New Poll" in-app notifications to eligible campus members.
 */
async function notifyEligibleVotersOnPublish(
  pollId: string,
  pollData: Omit<PollDocument, 'id'>,
  actor: UserDocument
): Promise<number> {
  try {
    const dirSnap = await getDocs(collection(db, USER_DIRECTORY_COLLECTION));
    const directoryEntries: Array<{
      uid: string;
      department: string;
      semester: number;
      societyIds: string[];
    }> = dirSnap.docs.map((d) => d.data() as UserDirectoryDocument);

    if (actor.role === 'advisor' || actor.role === 'admin') {
      try {
        const usersSnap = await getDocs(collection(db, USERS_COLLECTION));
        const seen = new Set(directoryEntries.map((u) => u.uid));
        for (const uDoc of usersSnap.docs) {
          const u = uDoc.data() as UserDocument;
          if (!seen.has(u.uid)) {
            directoryEntries.push({
              uid: u.uid,
              department: u.department,
              semester: u.semester,
              societyIds: u.societyIds ?? [],
            });
          }
        }
      } catch {
        // Ignore fallback error
      }
    }

    const eligibleUids = directoryEntries
      .filter((entry) => {
        if (!entry.uid || !VALID_ID_REGEX.test(entry.uid)) return false;
        if (entry.uid === actor.uid) return false;
        const elig = pollData.eligibility;
        if (elig.mode === 'all') return true;
        if (elig.mode === 'departments') return elig.departments.includes(entry.department);
        if (elig.mode === 'semesters') return elig.semesters.includes(entry.semester);
        if (elig.mode === 'society') {
          return Boolean(elig.societyId && entry.societyIds.includes(elig.societyId));
        }
        return false;
      })
      .map((e) => e.uid);

    if (eligibleUids.length === 0) return 0;

    let sent = 0;
    for (let i = 0; i < eligibleUids.length; i += BATCH_CHUNK_SIZE) {
      const chunk = eligibleUids.slice(i, i + BATCH_CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const targetUid of chunk) {
        const notifRef = doc(collection(db, NOTIFICATIONS_COLLECTION));
        batch.set(notifRef, {
          uid: targetUid,
          title: 'New Campus Poll Open',
          message: `${pollData.question.slice(0, 140)} — Cast your vote before it closes.`.slice(0, 500),
          type: 'poll',
          link: `/polls/${pollId}/results`,
          senderUid: actor.uid,
          senderName: (actor.name.trim() || 'Organizer').slice(0, 100),
          read: false,
          createdAt: serverTimestamp(),
        });
        sent += 1;
      }
      await batch.commit();
    }

    return sent;
  } catch (err) {
    console.warn('Poll notification broadcast partially skipped:', err);
    return 0;
  }
}

/**
 * Creates and publishes a new poll with 2–10 options and sends notifications to eligible voters.
 */
export async function createPoll(actor: UserDocument, input: CreatePollInput): Promise<string> {
  const question = input.question.trim().slice(0, 200);
  if (question.length < 3) {
    throw new Error('Poll question must be at least 3 characters.');
  }

  const description = input.description.trim().slice(0, 1500);

  const cleanedOptions = input.options
    .map((o, idx) => ({
      id: `opt_${idx + 1}`,
      title: o.title.trim().slice(0, 120),
      description: o.description.trim().slice(0, 400),
    }))
    .filter((o) => o.title.length > 0)
    .slice(0, 10);

  if (cleanedOptions.length < 2) {
    throw new Error('Please provide at least 2 poll options.');
  }

  const startDate = karachiInputToUtcDate(input.startTimeLocal);
  const closeDate = karachiInputToUtcDate(input.closeTimeLocal);
  if (!startDate || !closeDate) {
    throw new Error('Please choose valid start and close dates in Pakistan Standard Time.');
  }
  if (closeDate.getTime() <= startDate.getTime()) {
    throw new Error('Poll close date must be after the start date.');
  }

  if (input.eligibility.mode === 'departments' && input.eligibility.departments.length === 0) {
    throw new Error('Select at least one department for department-scoped polls.');
  }
  if (input.eligibility.mode === 'semesters' && input.eligibility.semesters.length === 0) {
    throw new Error('Select at least one semester for semester-scoped polls.');
  }
  if (input.eligibility.mode === 'society' && !input.eligibility.societyId) {
    throw new Error('Select a society for society-only polls.');
  }

  const optionsPayload: PollOption[] = cleanedOptions.map((o) =>
    o.description
      ? { id: o.id, title: o.title, description: o.description }
      : { id: o.id, title: o.title }
  );

  const optionCounts: Record<string, number> = {};
  for (const opt of optionsPayload) {
    optionCounts[opt.id] = 0;
  }

  const pollRef = doc(collection(db, POLLS_COLLECTION));
  const path = `${POLLS_COLLECTION}/${pollRef.id}`;

  const eligibilityPayload = {
    mode: input.eligibility.mode,
    departments:
      input.eligibility.mode === 'departments' ? input.eligibility.departments.slice(0, 30) : [],
    semesters:
      input.eligibility.mode === 'semesters' ? input.eligibility.semesters.slice(0, 12) : [],
    ...(input.eligibility.mode === 'society' && input.eligibility.societyId
      ? { societyId: input.eligibility.societyId }
      : {}),
  };

  const payload = {
    question,
    ...(description ? { description } : {}),
    options: optionsPayload,
    optionCounts,
    totalVotes: 0,
    startAt: Timestamp.fromDate(startDate),
    closeAt: Timestamp.fromDate(closeDate),
    status: 'open' as const,
    resultsVisibility: input.resultsVisibility,
    ...(input.societyId && VALID_ID_REGEX.test(input.societyId)
      ? { societyId: input.societyId }
      : {}),
    eligibility: eligibilityPayload,
    createdBy: actor.uid,
    createdByName: actor.name.trim().length >= 2 ? actor.name.trim().slice(0, 100) : 'Organizer',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await runTransaction(db, async (tx) => {
      tx.set(pollRef, payload);
    });

    await logPollAudit(actor.uid, 'CREATE_POLL', `${path} (${question})`);

    void notifyEligibleVotersOnPublish(
      pollRef.id,
      payload as unknown as Omit<PollDocument, 'id'>,
      actor
    );

    return pollRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Casts a first vote or changes an existing vote atomically in a Firestore transaction.
 */
export async function castOrChangeVote(
  pollId: string,
  user: UserDocument,
  input: CastVoteInput
): Promise<'created' | 'changed' | 'comment_updated'> {
  const path = `${POLLS_COLLECTION}/${pollId}/${VOTES_SUBCOLLECTION}/${user.uid}`;
  const cleanComment = input.comment.trim().slice(0, 600);
  const pollRef = doc(db, POLLS_COLLECTION, pollId);
  const voteRef = doc(db, POLLS_COLLECTION, pollId, VOTES_SUBCOLLECTION, user.uid);

  try {
    const outcome = await runTransaction(db, async (tx) => {
      const pollSnap = await tx.get(pollRef);
      if (!pollSnap.exists()) {
        throw new Error('This poll no longer exists.');
      }

      const poll = { ...(pollSnap.data() as Omit<PollDocument, 'id'>), id: pollSnap.id };
      const nowMs = Date.now();
      const startMs = poll.startAt?.toMillis?.() ?? 0;
      const closeMs = poll.closeAt?.toMillis?.() ?? 0;

      if (poll.status === 'closed' || nowMs >= closeMs) {
        throw new Error('This poll has already closed and is no longer accepting votes.');
      }
      if (nowMs < startMs) {
        throw new Error('Voting for this poll has not opened yet.');
      }
      if (!isUserEligibleForPoll(poll, user)) {
        throw new Error('Your account does not meet the eligibility criteria for this poll.');
      }
      if (!(input.optionId in (poll.optionCounts ?? {}))) {
        throw new Error('Please select a valid poll option.');
      }

      const voteSnap = await tx.get(voteRef);

      if (!voteSnap.exists()) {
        const nextCounts = {
          ...(poll.optionCounts ?? {}),
          [input.optionId]: (poll.optionCounts?.[input.optionId] ?? 0) + 1,
        };

        tx.set(voteRef, {
          uid: user.uid,
          pollId,
          optionId: input.optionId,
          comment: cleanComment,
          voterName: user.name.trim().slice(0, 100) || 'Campus Voter',
          voterDepartment: user.department.trim().slice(0, 100) || 'General',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        tx.update(pollRef, {
          optionCounts: nextCounts,
          totalVotes: (poll.totalVotes ?? 0) + 1,
          updatedAt: serverTimestamp(),
        });

        return 'created' as const;
      }

      const existingVote = voteSnap.data() as PollVoteDocument;
      if (existingVote.optionId === input.optionId) {
        tx.update(voteRef, {
          comment: cleanComment,
          updatedAt: serverTimestamp(),
        });
        return 'comment_updated' as const;
      }

      const oldOptionId = existingVote.optionId;
      const nextOldCount = Math.max(0, (poll.optionCounts?.[oldOptionId] ?? 0) - 1);
      const nextCounts = {
        ...(poll.optionCounts ?? {}),
        [oldOptionId]: nextOldCount,
        [input.optionId]: (poll.optionCounts?.[input.optionId] ?? 0) + 1,
      };

      tx.update(voteRef, {
        optionId: input.optionId,
        comment: cleanComment,
        updatedAt: serverTimestamp(),
      });

      tx.update(pollRef, {
        optionCounts: nextCounts,
        updatedAt: serverTimestamp(),
      });

      return 'changed' as const;
    });

    await logPollAudit(
      user.uid,
      outcome === 'created'
        ? 'CAST_POLL_VOTE'
        : outcome === 'changed'
          ? 'CHANGE_POLL_VOTE'
          : 'UPDATE_POLL_COMMENT',
      path
    );

    return outcome;
  } catch (error) {
    if (
      error instanceof Error &&
      !error.message.includes('Missing or insufficient permissions') &&
      !error.message.includes('PERMISSION_DENIED')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Closes an open poll early (Organizer / Advisor / Admin).
 */
export async function closePollEarly(actorUid: string, poll: PollDocument): Promise<void> {
  const path = `${POLLS_COLLECTION}/${poll.id}`;
  if (poll.status === 'closed') return;

  try {
    await updateDoc(doc(db, POLLS_COLLECTION, poll.id), {
      status: 'closed',
      updatedAt: serverTimestamp(),
    });
    await logPollAudit(actorUid, 'CLOSE_POLL_EARLY', `${path} (${poll.question})`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
