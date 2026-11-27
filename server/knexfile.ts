import type { Knex } from 'knex';
import { buildKnexConfig } from './src/db/config';

const config: { [key: string]: Knex.Config } = {
  development: buildKnexConfig(),
  production: buildKnexConfig(),
  test: buildKnexConfig(),
};

export default config;
