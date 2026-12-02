import { useCallback, useEffect, useState } from 'react';
import type {
  PollDocument,
  PollVoteDocument,
  SocietyDocument,
  UserDocument,
} from '../../../shared/types';
import {
  fetchMyVotesForPolls,
  listPollSocieties,
  subscribeToMyVote,
  subscribeToPollAllVotes,
  subscribeToPollById,
  subscribeToPolls,
} from '../services/pollService';

export function usePolls(user: UserDocument | null) {
  const [polls, setPolls] = useState<PollDocument[]>([]);
  const [societies, setSocieties] = useState<SocietyDocument[]>([]);
  const [myVotes, setMyVotes] = useState<Map<string, PollVoteDocument>>(new Map());
  const [loading, setLoading] = useState(Boolean(user));
  const [error, setError] = useState<string | null>(null);

  const refreshMyVotes = useCallback(
    async (pollList: PollDocument[], uid: string) => {
      const map = await fetchMyVotesForPolls(
        pollList.map((p) => p.id),
        uid
      );
      setMyVotes(map);
    },
    []
  );

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    void listPollSocieties()
      .then((sList) => {
        if (active) setSocieties(sList);
      })
      .catch(() => {
        // Non-blocking if societies are empty
      });

    const unsub = subscribeToPolls(
      (list) => {
        if (!active) return;
        setPolls(list);
        setLoading(false);
        void refreshMyVotes(list, user.uid);
      },
      (err) => {
        if (!active) return;
        setError(err.message);
        setLoading(false);
      }
    );

    return () => {
      active = false;
      unsub();
    };
  }, [user, refreshMyVotes]);

  return {
    polls,
    societies,
    myVotes,
    loading,
    error,
    reloadVotes: () => (user ? refreshMyVotes(polls, user.uid) : Promise.resolve()),
  };
}

export function usePollDetail(pollId: string | undefined, user: UserDocument | null) {
  const [poll, setPoll] = useState<PollDocument | null>(null);
  const [myVote, setMyVote] = useState<PollVoteDocument | null>(null);
  const [allVotes, setAllVotes] = useState<PollVoteDocument[]>([]);
  const [societies, setSocieties] = useState<SocietyDocument[]>([]);
  const [loading, setLoading] = useState(Boolean(pollId && user));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pollId || !user) {
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    void listPollSocieties()
      .then((list) => {
        if (active) setSocieties(list);
      })
      .catch(() => {});

    const unsubPoll = subscribeToPollById(
      pollId,
      (docData) => {
        if (!active) return;
        setPoll(docData);
        setLoading(false);
      },
      (err) => {
        if (!active) return;
        setError(err.message);
        setLoading(false);
      }
    );

    const unsubMyVote = subscribeToMyVote(
      pollId,
      user.uid,
      (voteData) => {
        if (active) setMyVote(voteData);
      },
      () => {}
    );

    const unsubAllVotes =
      user.role === 'admin'
        ? subscribeToPollAllVotes(
            pollId,
            (votes) => {
              if (active) setAllVotes(votes);
            },
            () => {}
          )
        : () => {};

    return () => {
      active = false;
      unsubPoll();
      unsubMyVote();
      unsubAllVotes();
    };
  }, [pollId, user]);

  return {
    poll,
    myVote,
    allVotes,
    societies,
    loading,
    error,
  };
}
