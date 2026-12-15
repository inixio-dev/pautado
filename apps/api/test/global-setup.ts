// SPDX-License-Identifier: AGPL-3.0-only
import { MongoBinary } from 'mongodb-memory-server';

export default async function setup() {
  await MongoBinary.getPath();
}
