import { useEffect, useMemo, useState } from 'react';
import type {
  CertificateDocument,
  EventDocument,
  FeedbackDocument,
  UserDocument,
} from '../../../shared/types';
import {
  computeRatingSummary,
  subscribeToEventCertificates,
  subscribeToEventFeedbackList,
  subscribeToMyEventCertificate,
  subscribeToMyEventFeedback,
} from '../services/certificateService';

export function useEventFeedbackAndCerts(
  event: EventDocument | null,
  user: UserDocument | null,
  canManage: boolean
) {
  const [myFeedback, setMyFeedback] = useState<FeedbackDocument | null>(null);
  const [myCertificate, setMyCertificate] = useState<CertificateDocument | null>(null);
  const [feedbackList, setFeedbackList] = useState<FeedbackDocument[]>([]);
  const [eventCertificates, setEventCertificates] = useState<CertificateDocument[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(event && user));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!event || !user) {
      setMyFeedback(null);
      setMyCertificate(null);
      setFeedbackList([]);
      setEventCertificates([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    let pendingSubs = canManage ? 4 : 2;
    const markSettled = () => {
      pendingSubs = Math.max(0, pendingSubs - 1);
      if (pendingSubs === 0) {
        setLoading(false);
      }
    };

    const unsubs: Array<() => void> = [];

    unsubs.push(
      subscribeToMyEventFeedback(
        event.id,
        user.uid,
        (fb) => {
          setMyFeedback(fb);
          markSettled();
        },
        (err) => {
          setError(err.message);
          markSettled();
        }
      )
    );

    unsubs.push(
      subscribeToMyEventCertificate(
        event.id,
        user.uid,
        (cert) => {
          setMyCertificate(cert);
          markSettled();
        },
        (err) => {
          setError(err.message);
          markSettled();
        }
      )
    );

    if (canManage) {
      unsubs.push(
        subscribeToEventFeedbackList(
          event.id,
          (list) => {
            setFeedbackList(list);
            markSettled();
          },
          (err) => {
            setError(err.message);
            markSettled();
          }
        )
      );

      unsubs.push(
        subscribeToEventCertificates(
          user,
          event,
          (certs) => {
            setEventCertificates(certs);
            markSettled();
          },
          (err) => {
            setError(err.message);
            markSettled();
          }
        )
      );
    }

    return () => {
      unsubs.forEach((unsub) => unsub());
    };
  }, [event, user, canManage]);

  const ratingSummary = useMemo(() => computeRatingSummary(feedbackList), [feedbackList]);

  return {
    myFeedback,
    myCertificate,
    feedbackList,
    eventCertificates,
    ratingSummary,
    loading,
    error,
  };
}
