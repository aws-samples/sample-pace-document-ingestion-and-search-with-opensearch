// Copyright 2022 Amazon.com and its affiliates; all rights reserved.
// This file is Amazon Web Services Content and may not be duplicated or distributed without permission.

export enum ActionTypes {
    STORE_USER = "STORE_USER",
    STORE_TOKEN = "STORE_TOKEN"
}

export const storeUser = (user:string) => ({
    type: ActionTypes.STORE_USER, user
})

export const storeToken = (token:string) => ({
    type: ActionTypes.STORE_TOKEN, token
})

