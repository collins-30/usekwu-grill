import { redirect } from 'next/navigation';

export default function Home() {
  redirect('/dashboard'); // non-managers are sent on to /orders by the layout
}
