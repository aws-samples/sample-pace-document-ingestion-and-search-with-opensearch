import React from 'react';

export const createDefaultUser = () => {
	
	return({
		user: { username: "" },
		updateUser: () => {
			console.warn("createDefaultUser");
		}
	});
};

//export const SessionContext = React.createContext({ user: undefined, updateUser: undefined });
export const SessionContext = React.createContext(createDefaultUser());
export const SessionProvider = (props) => {
	const [user,setUser] = React.useState({ username: null });
	console.log("access.SessionProvider - " + JSON.stringify(user.username));
	
	return(<>
		<SessionContext.Provider value={{user, updateUser: setUser }}>
			{props.children}
		</SessionContext.Provider>
	</>);
}