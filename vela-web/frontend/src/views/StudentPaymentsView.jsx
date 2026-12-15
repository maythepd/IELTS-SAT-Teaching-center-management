'use client';

import Link from 'next/link';
import { useState, useEffect } from 'react';
import { useData, Loading, PageTitle, Table, Badge, Action } from './SharedUiView';
import { api, money } from '../lib/api';
import { t } from '../lib/i18n';
export function Enrollments() {
  const state = useData('/student/enrollments');
  return <><PageTitle title="Đăng ký & học phí" />{state.data ? <section className="card"><Table rows={state.data} columns={[{
        key: 'name',
        label: 'Khóa học'
      }, {
        key: 'code',
        label: 'Lớp'
      }, {
        key: 'fee_snapshot',
        label: 'Học phí',
        render: r => money(r.fee_snapshot)
      }, {
        key: 'payment_status',
        label: 'Thanh toán',
        render: r => <Badge value={r.payment_status} />
      }, {
        key: 'status',
        label: 'Ghi danh',
        render: r => <Badge value={r.status} />
      }, {
        key: 'action',
        label: 'Chi tiết',
        render: r => <Link href={'/student/enrollments/' + r.enrollment_id}>{t('Xem / thanh toán')}</Link>
      }]} /></section> : <Loading {...state} />}</>;
}
export function Payment({
  id
}) {
  const state = useData('/student/enrollments/' + id),
    [payment, setPayment] = useState(null),
    [live, setLive] = useState(null), [pollError, setPollError] = useState('');
  useEffect(() => { setPayment(null); }, [id]);
  useEffect(() => {
    if (!state.data || state.data.status === 'SUCCESS' || state.data.status === 'CANCELLED') return;
    // Poll without clearing the loaded page. Refresh failures remain visible and retryable.
    let active = true, timer;
    const poll = async () => {
      try {
        const current = await api('/student/enrollments/' + id);
        if (!active) return;
        setLive(current); setPollError('');
        if (current.status === 'SUCCESS' || current.status === 'CANCELLED') return;
      } catch (error) { if (active) setPollError(error.message); }
      if (active) timer = setTimeout(poll, 5000);
    };
    timer = setTimeout(poll, 5000);
    return () => { active = false; clearTimeout(timer); };
  }, [id, state.data]);
  useEffect(() => { setLive(null); }, [id, state.data]);
  if (!state.data) return <Loading {...state} />;
  const e = live || state.data;
  return <><PageTitle title={e.name + ' · ' + e.code} subtitle="Xác nhận đủ tiền và đủ điều kiện lớp: hệ thống tự cấp quyền vào lớp."><button onClick={state.reload}>{t('Kiểm tra trạng thái')}</button></PageTitle><section className="card"><div className="inline"><Badge value={e.status} /><Badge value={e.payment_status} /></div><p className="course-price">{money(e.fee_snapshot)}</p>{e.status === 'SUCCESS' ? <Link href={'/student/classes/' + e.class_id}>{t('Vào lớp →')}</Link> : e.status === 'CANCELLED' ? <p className="notice">Đăng ký đã hủy. Liên hệ quản lý để đối soát khoản tiền nếu có.</p> : e.payment_status === 'PAID' ? <p className="notice">Đã nhận tiền. Đăng ký cần quản lý xử lý điều kiện lớp.</p> : new Date(e.starts_at) <= new Date() ? <p className="notice">Your enrollment is recorded and a salesperson will contact you shortly for payment.</p> : <Action className="primary" work={() => api('/student/enrollments/' + id + '/payment', {
        method: 'POST'
      })} onDone={setPayment}>{t('Hiện QR thanh toán')}</Action>}{pollError && <p className="error">Chưa cập nhật được trạng thái: {pollError}. Có thể bấm Kiểm tra trạng thái.</p>}{e.payment_status !== 'PAID' && e.status !== 'CANCELLED' && payment?.qr_url && <div style={{
        marginTop: 20
      }}><img src={payment.qr_url} alt="QR học phí riêng cho đăng ký" width="320" height="400" style={{
          objectFit: 'contain'
        }} /><p>QR đã điền số tiền và mã chuyển khoản riêng cho đăng ký này. Kiểm tra tài khoản nhận trước khi chuyển.</p><p>Nội dung bắt buộc: <strong>{payment.reference}</strong></p><p>Chuyển đúng {money(payment.amount)}. SePay hoặc Manager xác nhận tiền thực nhận; hệ thống tự hoàn tất ghi danh nếu lớp đủ điều kiện.</p></div>}</section><section className="card"><Table rows={e.payments} columns={[{
        key: 'reference',
        label: 'Nội dung'
      }, {
        key: 'amount',
        label: 'Số tiền',
        render: r => money(r.amount)
      }, {
        key: 'status',
        label: 'Trạng thái',
        render: r => <Badge value={r.status} />
      }]} /></section></>;
}
