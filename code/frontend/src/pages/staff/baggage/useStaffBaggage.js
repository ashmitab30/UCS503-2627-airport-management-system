import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../../../api/client.js';
import { friendlyError } from '../../../utils/friendlyError.js';
import {
  BAGGAGE_STATUSES,
  BAGGAGE_STATUS_LABELS,
  validateWeight,
} from '../../../utils/baggageValidation.js';

export function useStaffBaggage({ token, socket }) {
  const [baggageList, setBaggageList] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [statusCounts, setStatusCounts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  const [statusFilter, setStatusFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [tagLookupResult, setTagLookupResult] = useState(null);
  const [tagLookupLoading, setTagLookupLoading] = useState(false);
  const [tagLookupError, setTagLookupError] = useState(null);

  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [regBookingRef, setRegBookingRef] = useState('');
  const [regBookingData, setRegBookingData] = useState(null);
  const [regBookingError, setRegBookingError] = useState(null);
  const [regBookingLoading, setRegBookingLoading] = useState(false);
  const [regWeight, setRegWeight] = useState('');
  const [regLocation, setRegLocation] = useState('');
  const [regSubmitting, setRegSubmitting] = useState(false);
  const [regError, setRegError] = useState(null);

  const [statusModalTarget, setStatusModalTarget] = useState(null);
  const [statusModalLocation, setStatusModalLocation] = useState('');
  const [statusModalError, setStatusModalError] = useState(null);
  const [statusModalSubmitting, setStatusModalSubmitting] = useState(false);

  const [historyModalBag, setHistoryModalBag] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const loadBaggage = useCallback(
    async (targetPage = page) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (statusFilter !== 'all') params.set('status', statusFilter);
        if (debouncedSearch) {
          if (/^\d{5,10}$/.test(debouncedSearch)) {
            params.set('tag', debouncedSearch);
          } else {
            params.set('booking_ref', debouncedSearch);
          }
        }
        params.set('page', String(targetPage));
        params.set('limit', '50');

        const data = await apiFetch(`/baggage?${params.toString()}`, { token });
        const items = data.items || [];
        const total = data.total ?? items.length;
        setBaggageList(items);
        setTotalCount(total);
        setTotalPages(data.totalPages || Math.max(1, Math.ceil(total / 50)));

        if (statusFilter === 'all' && !debouncedSearch && targetPage === 1) {
          if (total <= items.length) {
            const counts = {};
            for (const st of BAGGAGE_STATUSES) counts[st] = 0;
            for (const item of items) {
              if (counts[item.status] !== undefined) counts[item.status] += 1;
            }
            setStatusCounts(counts);
          } else {
            setStatusCounts(null);
          }
        }
      } catch (err) {
        console.error('Failed to load baggage:', err);
        setError('Something went wrong loading baggage. Try again.');
      } finally {
        setLoading(false);
      }
    },
    [statusFilter, debouncedSearch, page, token]
  );

  useEffect(() => {
    loadBaggage(page);
  }, [loadBaggage, page]);

  const handleLookupTag = useCallback(
    async (tag) => {
      if (!tag || !tag.trim()) return;
      setTagLookupLoading(true);
      setTagLookupError(null);
      try {
        const data = await apiFetch(`/baggage/${encodeURIComponent(tag.trim())}`, { token });
        setTagLookupResult(data);
      } catch (err) {
        console.error('Tag lookup failed:', err);
        setTagLookupResult(null);
        setTagLookupError(
          err?.status === 404 || /not found/i.test(err?.message || '')
            ? `Bag tag "${tag.trim()}" not found.`
            : 'Something went wrong looking up that bag tag. Try again.'
        );
      } finally {
        setTagLookupLoading(false);
      }
    },
    [token]
  );

  useEffect(() => {
    if (!socket) return;
    const handleBaggageEvent = () => {
      loadBaggage(page);
      if (tagLookupResult) {
        handleLookupTag(tagLookupResult.tag_number);
      }
      if (historyModalBag) {
        apiFetch(`/baggage/${historyModalBag.tag_number}`, { token })
          .then((data) => setHistoryModalBag(data))
          .catch((err) => console.error('Failed to refresh scan history:', err));
      }
    };
    socket.on('baggage_updated', handleBaggageEvent);
    socket.on('baggage_registered', handleBaggageEvent);
    return () => {
      socket.off('baggage_updated', handleBaggageEvent);
      socket.off('baggage_registered', handleBaggageEvent);
    };
  }, [socket, page, tagLookupResult, historyModalBag, token, loadBaggage, handleLookupTag]);

  async function handleFindBooking() {
    if (!regBookingRef.trim()) {
      setRegBookingError('Please enter a booking reference (e.g. BK-IN101)');
      return;
    }
    setRegBookingLoading(true);
    setRegBookingError(null);
    setRegBookingData(null);
    try {
      const found = await apiFetch(
        `/baggage/booking-lookup?ref=${encodeURIComponent(regBookingRef.trim())}`,
        { token }
      );
      if (found.status !== 'checked_in') {
        setRegBookingError(
          `Booking ${found.booking_ref} is currently "${found.status}". Check the passenger in before adding baggage.`
        );
        return;
      }
      setRegBookingData(found);
      if (found.origin_code && !regLocation) {
        setRegLocation(`${found.origin_code} Check-in Counter`);
      }
    } catch (err) {
      console.error('Booking lookup failed:', err);
      setRegBookingError(
        err?.status === 404
          ? "We couldn't find that booking. Check the reference and try again."
          : 'Something went wrong. Try again.'
      );
    } finally {
      setRegBookingLoading(false);
    }
  }

  async function handleRegisterSubmit(e) {
    e.preventDefault();
    if (!regBookingData) {
      setRegError('Please verify the booking reference first.');
      return;
    }
    const weightValidation = validateWeight(regWeight);
    if (!weightValidation.valid) {
      setRegError(weightValidation.error);
      return;
    }

    setRegSubmitting(true);
    setRegError(null);
    try {
      const newBag = await apiFetch(`/bookings/${regBookingData.id}/baggage`, {
        method: 'POST',
        token,
        body: {
          weight: weightValidation.numeric,
          location: regLocation.trim() || undefined,
        },
      });

      setSuccessMessage(`Baggage registered successfully! Tag #${newBag.tag_number}`);
      setTimeout(() => setSuccessMessage(null), 5000);
      setRegisterModalOpen(false);
      setRegBookingRef('');
      setRegBookingData(null);
      setRegWeight('');
      setRegLocation('');
      loadBaggage(1);
    } catch (err) {
      console.error('Register baggage failed:', err);
      setRegError('Something went wrong. Try again.');
    } finally {
      setRegSubmitting(false);
    }
  }

  function handleOpenStatusModal(bag, targetStatus) {
    setStatusModalTarget({ bag, targetStatus });
    setStatusModalError(null);

    let defaultLoc = '';
    if (targetStatus === 'loaded') {
      defaultLoc = `${bag.origin_code || 'Ramp'} Loading Bay / Gate Ramp`;
    } else if (targetStatus === 'in_transit') {
      defaultLoc = `Aircraft Cargo Hold (${bag.flight_number || 'En Route'})`;
    } else if (targetStatus === 'arrived') {
      defaultLoc = `${bag.destination_code || 'Arrival'} Baggage Carousel`;
    } else if (targetStatus === 'lost') {
      defaultLoc = 'Baggage Service Office - Irregularity Report';
    }
    setStatusModalLocation(defaultLoc);
  }

  async function handleStatusSubmit(e) {
    e.preventDefault();
    if (!statusModalLocation.trim()) {
      setStatusModalError('Scan location is required for all status transitions.');
      return;
    }

    setStatusModalSubmitting(true);
    setStatusModalError(null);
    try {
      await apiFetch(`/baggage/${statusModalTarget.bag.id}/status`, {
        method: 'PATCH',
        token,
        body: {
          status: statusModalTarget.targetStatus,
          location: statusModalLocation.trim(),
        },
      });

      setSuccessMessage(
        `Bag #${statusModalTarget.bag.tag_number} updated to "${
          BAGGAGE_STATUS_LABELS[statusModalTarget.targetStatus]
        }"`
      );
      setTimeout(() => setSuccessMessage(null), 4000);
      const updatedBagId = statusModalTarget.bag.id;
      const updatedTag = statusModalTarget.bag.tag_number;
      setStatusModalTarget(null);
      loadBaggage(page);
      if (tagLookupResult && tagLookupResult.id === updatedBagId) {
        handleLookupTag(updatedTag);
      }
      if (historyModalBag && historyModalBag.id === updatedBagId) {
        const refreshed = await apiFetch(`/baggage/${updatedTag}`, { token });
        setHistoryModalBag(refreshed);
      }
    } catch (err) {
      console.error('Status update failed:', err);
      setStatusModalError(friendlyError(err));
    } finally {
      setStatusModalSubmitting(false);
    }
  }

  async function handleOpenHistoryDrawer(bag) {
    try {
      const data = await apiFetch(`/baggage/${bag.tag_number}`, { token });
      setHistoryModalBag(data);
    } catch (err) {
      console.error('Could not load scan history:', err);
      setError('Something went wrong loading scan history. Try again.');
    }
  }

  function handleResetFilters() {
    setStatusFilter('all');
    setSearchTerm('');
    setDebouncedSearch('');
    setTagLookupResult(null);
    setTagLookupError(null);
    setPage(1);
  }

  return {
    baggageList,
    totalCount,
    page,
    setPage,
    totalPages,
    statusCounts,
    loading,
    error,
    successMessage,
    statusFilter,
    setStatusFilter,
    searchTerm,
    setSearchTerm,
    debouncedSearch,
    tagLookupResult,
    setTagLookupResult,
    tagLookupLoading,
    tagLookupError,
    setTagLookupError,
    registerModalOpen,
    setRegisterModalOpen,
    regBookingRef,
    setRegBookingRef,
    regBookingData,
    regBookingError,
    setRegBookingError,
    regBookingLoading,
    regWeight,
    setRegWeight,
    regLocation,
    setRegLocation,
    regSubmitting,
    regError,
    setRegError,
    statusModalTarget,
    setStatusModalTarget,
    statusModalLocation,
    setStatusModalLocation,
    statusModalError,
    statusModalSubmitting,
    historyModalBag,
    setHistoryModalBag,
    loadBaggage,
    handleLookupTag,
    handleFindBooking,
    handleRegisterSubmit,
    handleOpenStatusModal,
    handleStatusSubmit,
    handleOpenHistoryDrawer,
    handleResetFilters,
  };
}
