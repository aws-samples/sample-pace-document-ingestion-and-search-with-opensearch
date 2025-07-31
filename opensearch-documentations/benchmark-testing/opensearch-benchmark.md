# OpenSearch Benchmark Performance Tests

### Pre-requisite
```shell
sudo yum install git -y
sudo yum -y install python-pip
pip install opensearch-benchmark
opensearch-benchmark -h
```

## Create Test Workloads from Existing Index
```shell
opensearch-benchmark create-workload \
--workload="10-k-new" \
--target-hosts="https://vpc-opensearchdomai-rq9uklrpjp0i-mqp6uo32dwztzrgbj5632y6fmq.us-east-1.es.amazonaws.com" \
--client-options="timeout:720,basic_auth_user:'admin',basic_auth_password:AFkv%MEiPUyy-zf7f-DiMP%pVY" \
--indices="10-k-new" \
--output-path="./"

opensearch-benchmark list workloads --workload-path="./10-k"
```

## Execute Load Tests Queries Against Cluster
```shell
opensearch-benchmark execute-test \
--target-hosts="https://vpc-opensearchdomai-rq9uklrpjp0i-mqp6uo32dwztzrgbj5632y6fmq.us-east-1.es.amazonaws.com" \
--client-options="timeout:720,basic_auth_user:'admin',basic_auth_password:AFkv%MEiPUyy-zf7f-DiMP%pVY" \
--pipeline="benchmark-only" \
--workload-path="10-k"
```

## Example Output Result
```shell
opensearch-benchmark execute-test --target-hosts="https://vpc-opensearchdomai-uaufoa5i4gff-5as55ieb6cbbjgcrimqjgm5ndi.us-east-1.es.amazonaws.com:443" --pipeline="benchmark-only" --workload-path="10-k-load-testing" --client-options="timeout:300"

   ____                  _____                      __       ____                  __                         __
  / __ \____  ___  ____ / ___/___  ____ ___________/ /_     / __ )___  ____  _____/ /_  ____ ___  ____ ______/ /__
 / / / / __ \/ _ \/ __ \\__ \/ _ \/ __ `/ ___/ ___/ __ \   / __  / _ \/ __ \/ ___/ __ \/ __ `__ \/ __ `/ ___/ //_/
/ /_/ / /_/ /  __/ / / /__/ /  __/ /_/ / /  / /__/ / / /  / /_/ /  __/ / / / /__/ / / / / / / / / /_/ / /  / ,<
\____/ .___/\___/_/ /_/____/\___/\__,_/_/   \___/_/ /_/  /_____/\___/_/ /_/\___/_/ /_/_/ /_/ /_/\__,_/_/  /_/|_|
    /_/

[INFO] [Test Execution ID]: acbbca8b-a7c9-4016-99f9-206821555b47
[INFO] Executing test with workload [10-k-load-testing] and provision_config_instance ['external'] with version [2.11.0].

[WARNING] indexing_total_time is 158236 ms indicating that the cluster is not in a defined clean state. Recorded index time metrics may be misleading.
[WARNING] refresh_total_time is 11906 ms indicating that the cluster is not in a defined clean state. Recorded index time metrics may be misleading.
[WARNING] flush_total_time is 49733 ms indicating that the cluster is not in a defined clean state. Recorded index time metrics may be misleading.
Running query-match-all                                                        [100% done]

------------------------------------------------------
    _______             __   _____
   / ____(_)___  ____ _/ /  / ___/_________  ________
  / /_  / / __ \/ __ `/ /   \__ \/ ___/ __ \/ ___/ _ \
 / __/ / / / / / /_/ / /   ___/ / /__/ /_/ / /  /  __/
/_/   /_/_/ /_/\__,_/_/   /____/\___/\____/_/   \___/
------------------------------------------------------

|                                                         Metric |                Task |       Value |   Unit |
|---------------------------------------------------------------:|--------------------:|------------:|-------:|
|                     Cumulative indexing time of primary shards |                     |     2.63727 |    min |
|             Min cumulative indexing time across primary shards |                     |           0 |    min |
|          Median cumulative indexing time across primary shards |                     | 1.66667e-05 |    min |
|             Max cumulative indexing time across primary shards |                     |     0.24755 |    min |
|            Cumulative indexing throttle time of primary shards |                     |           0 |    min |
|    Min cumulative indexing throttle time across primary shards |                     |           0 |    min |
| Median cumulative indexing throttle time across primary shards |                     |           0 |    min |
|    Max cumulative indexing throttle time across primary shards |                     |           0 |    min |
|                        Cumulative merge time of primary shards |                     |           0 |    min |
|                       Cumulative merge count of primary shards |                     |           0 |        |
|                Min cumulative merge time across primary shards |                     |           0 |    min |
|             Median cumulative merge time across primary shards |                     |           0 |    min |
|                Max cumulative merge time across primary shards |                     |           0 |    min |
|               Cumulative merge throttle time of primary shards |                     |           0 |    min |
|       Min cumulative merge throttle time across primary shards |                     |           0 |    min |
|    Median cumulative merge throttle time across primary shards |                     |           0 |    min |
|       Max cumulative merge throttle time across primary shards |                     |           0 |    min |
|                      Cumulative refresh time of primary shards |                     |    0.198433 |    min |
|                     Cumulative refresh count of primary shards |                     |         684 |        |
|              Min cumulative refresh time across primary shards |                     |           0 |    min |
|           Median cumulative refresh time across primary shards |                     |           0 |    min |
|              Max cumulative refresh time across primary shards |                     |   0.0660667 |    min |
|                        Cumulative flush time of primary shards |                     |    0.828883 |    min |
|                       Cumulative flush count of primary shards |                     |          86 |        |
|                Min cumulative flush time across primary shards |                     |           0 |    min |
|             Median cumulative flush time across primary shards |                     | 0.000266667 |    min |
|                Max cumulative flush time across primary shards |                     |    0.121167 |    min |
|                                        Total Young Gen GC time |                     |        2.46 |      s |
|                                       Total Young Gen GC count |                     |         161 |        |
|                                          Total Old Gen GC time |                     |           0 |      s |
|                                         Total Old Gen GC count |                     |           0 |        |
|                                                     Store size |                     |     5.38648 |     GB |
|                                                  Translog size |                     |  9.6811e-06 |     GB |
|                                         Heap used for segments |                     |           0 |     MB |
|                                       Heap used for doc values |                     |           0 |     MB |
|                                            Heap used for terms |                     |           0 |     MB |
|                                            Heap used for norms |                     |           0 |     MB |
|                                           Heap used for points |                     |           0 |     MB |
|                                    Heap used for stored fields |                     |           0 |     MB |
|                                                  Segment count |                     |          57 |        |
|                                                 Min Throughput | single-vector-query |       51.59 |  ops/s |
|                                                Mean Throughput | single-vector-query |       51.92 |  ops/s |
|                                              Median Throughput | single-vector-query |       51.97 |  ops/s |
|                                                 Max Throughput | single-vector-query |       52.04 |  ops/s |
|                                        50th percentile latency | single-vector-query |     86513.6 |     ms |
|                                        90th percentile latency | single-vector-query |      141294 |     ms |
|                                        99th percentile latency | single-vector-query |      155977 |     ms |
|                                      99.9th percentile latency | single-vector-query |      194713 |     ms |
|                                     99.99th percentile latency | single-vector-query |      200231 |     ms |
|                                       100th percentile latency | single-vector-query |      200754 |     ms |
|                                   50th percentile service time | single-vector-query |     740.938 |     ms |
|                                   90th percentile service time | single-vector-query |     905.512 |     ms |
|                                   99th percentile service time | single-vector-query |     1019.85 |     ms |
|                                 99.9th percentile service time | single-vector-query |     1313.07 |     ms |
|                                99.99th percentile service time | single-vector-query |     1865.11 |     ms |
|                                  100th percentile service time | single-vector-query |     2255.04 |     ms |
|                                                     error rate | single-vector-query |        1.12 |      % |

WARNING] Error rate is 1.12 for operation 'single-vector-query'. Please check the logs.

----------------------------------
[INFO] SUCCESS (took 1278 seconds)
----------------------------------
```

